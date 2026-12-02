'use strict';

const photoExtraPeriods=[[31,'早读'],[32,'晚自习'],[33,'课后服务']];
const photoPeriodName=period=>photoExtraPeriods.find(([id])=>id===period)?.[1]||'第 '+period+' 节';
const photoPeriodOrder=period=>period===31?1:period<=30?period+1:period===33?32:33;

const PhotoTimetable=(()=>{
  const weekdays=['一','二','三','四','五','六','日'];
  const english=['mon','tue','wed','thu','fri','sat','sun'];
  const clock='(?:[01]?\\d|2[0-3])[:：][0-5]\\d';
  const timeRange=new RegExp('('+clock+')\\s*[-—–−‐‑~～至到]+\\s*('+clock+')');
  const clockFragment=new RegExp('^(?:'+clock+'|[-—–−‐‑~～至到]+)+$');
  const clockText=value=>value.replace('：',':').padStart(5,'0');
  const clean=value=>value.normalize('NFKC').replace(/[\s\u200b]+/g,'');
  const breakText=text=>/^(?:大课间|课间操|午餐|午休|放学|广播操|阳光体育活动)/.test(clean(text));
  const sideLabel=text=>{
    const value=clean(text).replace(timeRange,'').replace(/[()【】]/g,'');
    if(/^(早读|晨读|早自习)$/.test(value)) return 31;
    if(/^(晚自习|晚修|晚读)$/.test(value)) return 32;
    if(/^(课后服务|課後服務|课后托管)$/.test(value)) return 33;
    return periodInfo(value);
  };
  const dayNumber=text=>{
    const cn=/^(?:星期|礼拜|禮拜|周|週)([一二三四五六日天1-7])$/.exec(clean(text));
    if(cn) return Number(cn[1])||weekdays.indexOf(cn[1]==='天'?'日':cn[1])+1;
    const en=/^(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\.?$/i.exec(clean(text));
    return en?english.indexOf(en[1].slice(0,3).toLowerCase())+1:0;
  };
  const periodInfo=text=>{
    const name=clean(text).replace(timeRange,'').replace(/[()【】]/g,'');
    const match=/^(?:第?([1-9]\d?|[一二三四五六七八九十]{1,3})(?:节|節|课|課)|([1-9]\d?)|(?:period|p)([1-9]\d?))$/i.exec(name);
    if(!match) return 0;
    const value=match.slice(1).find(Boolean), digits='一二三四五六七八九', parts=value.split('十');
    const chinese=parts.length===2?10*(parts[0]?digits.indexOf(parts[0])+1:1)+(digits.indexOf(parts[1])+1):digits.indexOf(value)+1;
    const number=Number(value)||chinese;
    return number>=1&&number<=30?number:0;
  };
  const projection=(line,axis)=>axis==='x'?line.cx:line.cy;
  function anchors(candidates,axis,tolerance,maxSlope=0) {
    const across=axis==='x'?'y':'x';
    const sets=candidates.flatMap(line=>[line,...(maxSlope?candidates:[])].map(end=>{
      const span=projection(end,axis)-projection(line,axis);
      const slope=span?(projection(end,across)-projection(line,across))/span:0;
      if(Math.abs(slope)>maxSlope) return [];
      const close=candidates.filter(other=>Math.abs(projection(other,across)-projection(line,across)
        -slope*(projection(other,axis)-projection(line,axis)))<=tolerance)
        .sort((a,b)=>projection(a,axis)-projection(b,axis));
      const ids=new Set(close.map(x=>x.number));
      if(ids.size!==close.length||close.length<2) return [];
      if(close.some((item,index)=>index>0&&(item.number<=close[index-1].number
          ||projection(item,axis)-projection(close[index-1],axis)<.017))) return [];
      return close;
    }));
    return sets.sort((a,b)=>b.length-a.length)[0]||[];
  }
  function infer(lines) {
    const days=lines.filter(x=>x.day&&x.score>=.72).slice(0,42).map(x=>({...x,number:x.day}));
    const periods=lines.filter(x=>x.period&&x.score>=.74).map(x=>({...x,number:x.period}));
    const layouts=['x','y'].map(dayAxis=>{
      const periodAxis=dayAxis==='x'?'y':'x';
      const dayHeads=anchors(days,dayAxis,.025,.18);
      const periodHeads=anchors(periods,periodAxis,.045);
      const dayEdge=dayHeads[0]?projection(dayHeads[0],periodAxis):0;
      const periodEdge=periodHeads[0]?projection(periodHeads[0],dayAxis):0;
      const valid=dayHeads.length>=2&&periodHeads.length>=2
        &&dayHeads.every(h=>projection(h,dayAxis)>periodEdge+.018)
        &&periodHeads.every(h=>projection(h,periodAxis)>dayEdge+.017);
      return {dayAxis,periodAxis,dayHeads,periodHeads,dayEdge,periodEdge,score:valid?dayHeads.length+periodHeads.length:0};
    }).sort((a,b)=>b.score-a.score);
    return layouts[0].score>layouts[1].score?layouts[0]:null;
  }
  function straighten(lines,layout) {
    if(!layout) return lines;
    const {dayAxis,periodAxis,dayHeads,periodHeads,dayEdge,periodEdge}=layout;
    const slope=(heads,across,along)=>{
      const first=heads[0], last=heads[heads.length-1];
      return (projection(last,across)-projection(first,across))/(projection(last,along)-projection(first,along));
    };
    const daySlope=slope(dayHeads,periodAxis,dayAxis), periodSlope=slope(periodHeads,dayAxis,periodAxis);
    if(Math.abs(daySlope)>.21||Math.abs(periodSlope)>.21) return lines;
    const adjusted=line=>{
      const day=projection(line,dayAxis), period=projection(line,periodAxis);
      const a=day-periodSlope*(period-dayEdge), b=period-daySlope*(day-periodEdge);
      return {...line,cx:dayAxis==='x'?a:b,cy:dayAxis==='x'?b:a};
    };
    layout.dayHeads=dayHeads.map(adjusted);
    layout.periodHeads=periodHeads.map(adjusted);
    layout.dayEdge=projection(layout.dayHeads[0],periodAxis);
    layout.periodEdge=projection(layout.periodHeads[0],dayAxis);
    return lines.map(adjusted);
  }
  function locate(line,heads,axis,margin) {
    const value=projection(line,axis);
    const ranked=heads.map(h=>({h,distance:Math.abs(value-projection(h,axis))})).sort((a,b)=>a.distance-b.distance);
    const [first,second]=ranked;
    if(!second) return 0;
    const near=projection(first.h,axis);
    const spacing=Math.min(...heads.filter(x=>x!==first.h).map(x=>{
      const steps=Math.abs(x.number-first.h.number);
      return Math.abs(projection(x,axis)-near)/steps;
    }));
    const size=axis==='x'?line.w:line.h;
    if(first.distance>spacing*.45||second.distance-first.distance<spacing*margin
        ||size>spacing*1.1) return 0;
    return first.h.number;
  }
  function timetableLines(input) {
    return input.slice(0,360).filter(line=>typeof line?.text==='string'&&line.text.trim()&&
        ['x','y','w','h','score'].every(key=>Number.isFinite(line[key])&&line[key]>=0&&line[key]<=1))
      .map((line,id)=>({...line,text:line.text.slice(0,180),id,cx:line.x+line.w/2,cy:line.y+line.h/2,
        day:dayNumber(line.text),period:periodInfo(line.text)}));
  }
  function tableRows(lines,layout) {
    const {dayAxis,periodAxis,dayHeads,periodHeads,dayEdge,periodEdge}=layout;
    const lineDay=line=>projection(line,dayAxis), lineRow=line=>projection(line,periodAxis);
    const firstDay=lineDay(dayHeads[0]), dayGap=lineDay(dayHeads[1])-firstDay;
    const dayBoundary=firstDay-dayGap*.49;
    const original=periodHeads.map(h=>({anchor:h,number:h.number,position:lineRow(h),range:null,break:false}));
    const baseGap=Math.min(...original.slice(1).map((row,i)=>row.position-original[i].position));
    const headerLines=lines.filter(l=>lineDay(l)<dayBoundary&&lineRow(l)>dayEdge+baseGap*.35);
    const exclusions=new Set();
    const rangeFor=text=>{
      const match=timeRange.exec(clean(text));
      if(!match) return null;
      const start=clockText(match[1]), end=clockText(match[2]);
      return start<end?[start,end]:null;
    };
    const clockLines=headerLines.filter(l=>l.score>=.80&&rangeFor(l.text)&&
      (sideLabel(l.text)||clean(l.text).replace(timeRange,'').replace(/[()【】]/g,'')===''));
    if(dayAxis==='x') {
      const fragments=headerLines.filter(l=>l.score>=.78&&!rangeFor(l.text)&&clockFragment.test(clean(l.text)));
      const joined=new Set();
      for(const fragment of fragments) {
        if(joined.has(fragment.id)) continue;
        const pieces=fragments.filter(l=>Math.abs(lineRow(l)-lineRow(fragment))<baseGap*.20).sort((a,b)=>a.x-b.x);
        const text=pieces.map(l=>clean(l.text)).join('');
        if(pieces.length<2||pieces[pieces.length-1].x+pieces[pieces.length-1].w-pieces[0].x>.30||
            !rangeFor(text)||text.replace(timeRange,'')!=='') continue;
        pieces.forEach(l=>{joined.add(l.id);exclusions.add(l.id);});
        clockLines.push({...fragment,text});
      }
    }
    const owner=(candidate,rows,tolerance)=>{
      const nearest=rows.map(row=>[row,Math.abs(row.position-lineRow(candidate))]).sort((a,b)=>a[1]-b[1]);
      if(!nearest.length||nearest[0][1]>tolerance||
          (nearest[1]&&nearest[1][1]-nearest[0][1]<baseGap*.16)) return null;
      return nearest[0][0];
    };
    const breaks=lines.filter(l=>breakText(l.text)&&lineRow(l)>dayEdge+baseGap*.4);
    const extra=headerLines.filter(l=>l.score>=.76&&Math.abs(lineDay(l)-periodEdge)<Math.max(.057,dayGap*.50)
      &&sideLabel(l.text)>30);
    const specialRows=extra.filter(l=>extra.filter(o=>sideLabel(o.text)===sideLabel(l.text)).length===1)
      .map(l=>({anchor:l,number:sideLabel(l.text),position:lineRow(l),range:null,break:false}));
    const rows=[...original,...specialRows];
    for(const row of rows) {
      exclusions.add(row.anchor.id);
      const own=row.anchor.score>=.8?rangeFor(row.anchor.text):null;
      const candidates=clockLines.filter(l=>owner(l,rows,baseGap*.45)===row);
      candidates.forEach(l=>exclusions.add(l.id));
      const alternatives=new Map(candidates.map(l=>[rangeFor(l.text).join('/'),rangeFor(l.text)]));
      if(own) alternatives.set(own.join('/'),own);
      row.range=alternatives.size===1?alternatives.values().next().value:null;
    }
    for(const clockLine of clockLines) {
      exclusions.add(clockLine.id);
      if(owner(clockLine,rows,baseGap*.45)) continue;
      if(breaks.some(l=>Math.abs(lineRow(l)-lineRow(clockLine))<baseGap*.34)) {
        rows.push({position:lineRow(clockLine),number:0,break:true});
        continue;
      }
      const position=lineRow(clockLine);
      const before=original.filter(row=>row.position<position).pop();
      const after=original.find(row=>row.position>position);
      if(before&&after&&after.number===before.number+2&&
          clockLines.filter(l=>lineRow(l)>before.position+baseGap*.45&&lineRow(l)<after.position-baseGap*.45&&
            !breaks.some(b=>Math.abs(lineRow(b)-lineRow(l))<baseGap*.34)).length===1) {
        const days=new Set(lines.filter(l=>l.score>=.83&&lineDay(l)>=dayBoundary&&Math.abs(lineRow(l)-position)<baseGap*.29)
          .map(l=>locate(l,dayHeads,dayAxis,.17)).filter(Boolean));
        if(days.size>=2&&before.range&&after.range) {
          const range=rangeFor(clockLine.text);
          if(range[0]>=before.range[1]&&range[1]<=after.range[0])
            rows.push({position,number:before.number+1,range,break:false});
        }
      }
    }
    for(const line of breaks) {
      if(!owner(line,rows,baseGap*.32)) rows.push({position:lineRow(line),number:0,break:true});
    }
    rows.sort((a,b)=>a.position-b.position);
    return {rows,exclusions,dayBoundary,lineRow,lineDay,baseGap,owner};
  }
  function parse(input) {
    const lines=timetableLines(input);
    const layout=infer(lines), periods=new Map(), entries=[], cells=new Map();
    const positioned=straighten(lines,layout);
    const table=layout?tableRows(positioned,layout):null;
    const heads=new Set(layout?layout.dayHeads.map(x=>x.id):[]);
    for(const row of table?.rows||[]) if(row.range) periods.set(row.number,row.range);
    for(const line of positioned) {
      if(heads.has(line.id)||table?.exclusions.has(line.id)||
          /^(?:课程表|課程表|课表|課表|时间|時間|节次|節次|上午|下午|晚上|午休|节次时间|節次時間|星期|周次|[-—]+)$/.test(clean(line.text))) continue;
      if(table&&(table.lineDay(line)<table.dayBoundary||table.lineRow(line)<=layout.dayEdge+table.baseGap*.30)) continue;
      if(breakText(line.text)) continue;
      const target=table?.owner(line,table.rows,table.baseGap*.47);
      if(target?.break) continue;
      const after=table&&table.lineRow(line)>table.rows[table.rows.length-1].position+table.baseGap*.55;
      if(after&&(/^(备注|注[:：]|本表|\d+[.、])/.test(clean(line.text))||
          (layout.dayAxis==='x'?line.w:line.h)>.28)) continue;
      const day=layout?locate(line,layout.dayHeads,layout.dayAxis,.17):0;
      if(target?.number===33&&(!day&&((layout.dayAxis==='x'?line.w:line.h)>.17)||
          /自愿参加/.test(line.text))) continue;
      const period=target?.number||0;
      const candidate={day,period,line};
      if(day&&period) {
        const key=day+'/'+period;
        if(!cells.has(key)) cells.set(key,[]);
        cells.get(key).push(candidate);
      } else entries.push([candidate]);
    }
    entries.push(...cells.values());
    const courses=[];
    for(const cell of entries) {
      const candidates=cell.sort((a,b)=>a.line.cy-b.line.cy);
      const metadata=candidates.filter(({line})=>/^(?:教师|老師|老师|教室|地点|地點)\s*[:：]/.test(line.text));
      const main=candidates.filter(x=>!metadata.includes(x));
      for(const {line,day,period} of main.length===1?main:candidates) {
        const parts=line.text.split(/\s*(?=(?:教师|老師|老师|教室|地点|地點)\s*[:：])/);
        let name=parts.shift(), repeat='weekly', location='', teacher='';
        const details=main.length===1?[...parts,...metadata.map(x=>x.line.text)]:parts;
        for(const value of details) {
          if(/^(?:教师|老師|老师)\s*[:：]/.test(value)) teacher=value.replace(/^[^:：]+[:：]\s*/,'');
          if(/^(?:教室|地点|地點)\s*[:：]/.test(value)) location=value.replace(/^[^:：]+[:：]\s*/,'');
        }
        const parity=/(?:\s*[（(【\[]\s*([单双單雙])周\s*[）)】\]]|\s+([单双單雙])周|([单双單雙])周)$/.exec(name);
        if(parity) {
          repeat=/[单單]/.test(parity[0])?'oddWeeks':'evenWeeks';
          name=name.slice(0,parity.index).trim();
        }
        const unusual=/\d\s*[-—–~～至到]\s*\d+\s*(?:周|週|节|節)|\d+\s*(?:周|週)|隔周|临时|輪換|轮换/.test(name);
        const ambiguous=candidates.length>1&&main.length!==1;
        courses.push({ids:[line.id,...(main.length===1?metadata.map(x=>x.line.id):[])],source:line.text,
          name,day,period,location,teacher,repeat:unusual?'':repeat,
          review:!day||!period||unusual||ambiguous||line.score<.83||details.some(x=>!x.trim())});
      }
    }
    return {lines,courses,periods,layout:!!layout};
  }
  return {parse};
})();

function photoTermDates(lines,current) {
  const text=lines.filter(line=>line.score>=.83).map(line=>line.text.normalize('NFKC')).join(' ');
  const dates=[...text.matchAll(/(20\d{2})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})\s*日?/g)]
    .map(([,year,month,day])=>year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0')).filter(M.validDate);
  const academic=/(20\d{2})\s*[-—–至]\s*(20\d{2})\s*学年(?:度)?\s*第?\s*([一二12])\s*学期/.exec(text);
  const effective=/(20\d{2})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})\s*日?\s*起(?:执行|实施|生效)/.exec(text);
  const signedStart=effective?[effective[1],effective[2].padStart(2,'0'),effective[3].padStart(2,'0')].join('-'):'';
  const datedRange=/20\d{2}\s*[年./-]\s*\d{1,2}\s*[月./-]\s*\d{1,2}\s*日?\s*(?:至|到|—|–|~|～)\s*20\d{2}/.test(text);
  if(datedRange&&dates.length===2&&dates[0]<=dates[1]) return {start:dates[0],end:dates[1],label:'照片日期'};
  if(academic&&Number(academic[2])===Number(academic[1])+1) {
    const second=/[二2]/.test(academic[3]);
    const year=second?academic[2]:academic[1];
    const start=M.validDate(signedStart)?signedStart:year+(second?'-02-01':'-09-01');
    const end=academic[2]+(second?'-07-31':'-01-31');
    if(start<=end) return {start,end,label:'按照片学期估算'};
  }
  if(M.validDate(signedStart)) return {start:signedStart,end:M.shift(signedStart,180),label:'按照片生效日期估算'};
  if(current?.end>=M.today()) return {start:current.start,end:current.end,label:'沿用当前课表日期'};
  const start=M.today();
  return {start,end:M.shift(start,120),label:'默认日期，可调整'};
}

let photoRequested=false;
function startPhotoImport(camera) {
  if(photoRequested) { message('正在识别课表照片，请稍候'); return; }
  close();
  photoRequested=true;
  message('正在准备离线识别…');
  DreamerAndroid.chooseSchedulePhoto(camera);
}
const canImportPhoto=()=>typeof window.DreamerAndroid?.chooseSchedulePhoto==="function";
const photoImportActions=()=>canImportPhoto()?[
  ['拍摄课程表',()=>startPhotoImport(true),'camera'],
  ['从相册导入课程表',()=>startPhotoImport(false),'image']
]:[];

function photoCard(course,index) {
  const dayOptions=[['','选择星期'],...M.days.map((day,i)=>[i+1,day])];
  const periodOptions=[['','选择节次'],...Array.from({length:30},(_,i)=>[i+1,photoPeriodName(i+1)]),...photoExtraPeriods];
  return '<fieldset class="photo-course" data-course="'+index+'" data-review="'+course.review+'" data-lines="'+course.ids.join(' ')+'"><legend>'
    +(course.review?'待核对 · ':'')+(index+1)+'</legend>'
    +(course.source?'<p class="photo-source">照片原文 · '+esc(course.source)+'</p>':'')
    +textField('courseName','课程名称',course.name)
    +'<div class="photo-fields">'+select('courseDay','星期',dayOptions,course.day||'')
    +select('coursePeriod','节次',periodOptions,course.period||'')+'</div>'
    +'<div class="photo-fields">'+select('courseRepeat','重复',[['','选择重复规则'],...Object.entries(repeatLabels)],course.repeat)
    +textField('courseLocation','教室',course.location)+'</div>'
    +textField('courseTeacher','教师',course.teacher)
    +checkbox('courseSkip','跳过这条文字',false)+'</fieldset>';
}
const emptyPhotoCourse=()=>({ids:[],source:'',name:'',day:0,period:0,location:'',teacher:'',repeat:'weekly',review:true});
function photoTimeRow(number,range) {
  const values=range||['',''];
  return '<fieldset class="photo-time" data-period="'+number+'" hidden><legend>'+photoPeriodName(number)+'</legend>'
    +'<div class="photo-fields">'+field('periodStart','开始',{type:'time',value:values[0]})
    +field('periodEnd','结束',{type:'time',value:values[1]})+'</div></fieldset>';
}

function savePhotoReview(values,form) {
  if(!values.checkedPhoto) throw Error('请对照照片核对课程、节次和漏识别的内容');
  if(!M.validDate(values.start)||!M.validDate(values.end)||values.start>values.end) throw Error('请选择有效的学期日期');
  const entries=[], courses=new Map(), periods=new Map(), seen=new Map();
  for(const card of form.querySelectorAll('.photo-course')) {
    const {courseSkip,courseName,courseDay,coursePeriod,courseLocation,courseTeacher,courseRepeat}=card.elements;
    if(courseSkip.checked) continue;
    const name=courseName.value.trim(), day=Number(courseDay.value), period=Number(coursePeriod.value), repeat=courseRepeat.value;
    if(!name||!day||!period||!Object.prototype.hasOwnProperty.call(repeatLabels,repeat)) {
      card.closest('details').open=true;
      card.scrollIntoView({block:'start'});
      throw Error('第 '+(Number(card.dataset.course)+1)+' 条未填写完整。请核对或勾选跳过');
    }
    const key=day+'/'+period, used=seen.get(key)||[];
    if(used.length&&(repeat==='weekly'||used.includes('weekly')||used.includes(repeat))) {
      card.closest('details').open=true;
      throw Error(M.days[day-1]+photoPeriodName(period)+'存在重复或冲突，请对照照片修正');
    }
    seen.set(key,[...used,repeat]);
    if(!courses.has(name)) courses.set(name,{id:'course-'+courses.size,name,systemImage:'book.closed'});
    const periodId='period-'+period;
    if(!periods.has(period)) {
      const times=form.querySelector('.photo-time[data-period="'+period+'"]');
      const start=times.elements.periodStart.value, end=times.elements.periodEnd.value;
      if(!start||!end||start>=end) {
        times.closest('details').open=true;
        throw Error(photoPeriodName(period)+'的上下课时间无效');
      }
      periods.set(period,{id:periodId,orderIndex:photoPeriodOrder(period),name:photoPeriodName(period),startMinute:M.minute(start),endMinute:M.minute(end)});
    }
    entries.push({id:'slot-'+entries.length,courseID:courses.get(name).id,periodID:periodId,weekday:day,
      repeatRule:repeat,teacher:courseTeacher.value,location:courseLocation.value});
  }
  if(!entries.length) throw Error('请至少保留一门课程');
  const sorted=[...periods.values()].sort((a,b)=>a.orderIndex-b.orderIndex);
  if(sorted.some((period,index)=>index>0&&period.startMinute<sorted[index-1].endMinute)) {
    form.querySelector('.photo-edit-times').open=true;
    throw Error('节次时间重叠或顺序不一致，请核对上下课时间');
  }
  const imported=M.importTimetable(data,{version:1,name:requireText(values.name),localStartDate:values.start,
    localEndDate:values.end,firstWeekParity:values.parity,courses:[...courses.values()],periods:sorted,schedules:entries,overrides:[]});
  save(imported.data,true);
  go('table',{id:imported.table.id});
  message('已导入 '+entries.length+' 条课程安排');
}

function wirePhotoReview(form) {
  const timeRows=[...form.querySelectorAll('.photo-time')];
  const courseEditor=form.querySelector('.photo-edit-courses');
  const timeEditor=form.querySelector('.photo-edit-times');
  function updatePhotoForm() {
    const used=new Set();
    const days=M.days.map(()=>[]);
    let pending=0, uncertain=0;
    for(const card of form.querySelectorAll('.photo-course')) {
      const {courseSkip,courseName,courseDay,coursePeriod,courseRepeat}=card.elements;
      const skip=courseSkip.checked;
      card.classList.toggle('skipped',skip);
      if(skip) continue;
      const period=coursePeriod.value, day=Number(courseDay.value), name=courseName.value.trim();
      if(period) used.add(period);
      if(!period||!day||!name||!courseRepeat.value) pending++;
      if(card.dataset.review==='true') uncertain++;
      if(day) days[day-1].push({name,period,repeat:courseRepeat.value});
    }
    const times=new Map();
    for(const period of timeRows) {
      period.hidden=period.disabled=!used.has(period.dataset.period);
      if(period.hidden) continue;
      const {periodStart,periodEnd}=period.elements;
      if(periodStart.value&&periodEnd.value&&periodStart.value<periodEnd.value)
        times.set(period.dataset.period,periodStart.value+'–'+periodEnd.value);
    }
    const missingTime=used.size-times.size;
    form.querySelector('.photo-summary').innerHTML=days.map((entries,index)=>{
      if(!entries.length) return '';
      const records=entries.sort((a,b)=>photoPeriodOrder(Number(a.period))-photoPeriodOrder(Number(b.period)));
      return '<section><h3>'+M.days[index]+'</h3>'+group(records.map(({name,period,repeat})=>row(name||'待填写课程',{
        detail:[period?photoPeriodName(Number(period)):'节次待确认',repeat&&repeat!=='weekly'?repeatLabels[repeat]:''].filter(Boolean).join(' · '),
        value:times.get(period)||'时间待确认'
      })).join(''))+'</section>';
    }).join('');
    form.querySelector('.photo-review-status').textContent=[
      pending?pending+' 条课程的名称或位置待确认':'',
      missingTime?missingTime+' 个节次的时间待确认':'',
      uncertain?uncertain+' 条识别结果建议核对':''
    ].filter(Boolean).join(' · ');
    form.elements.checkedPhoto.checked=false;
    return {pending,uncertain,missingTime};
  }
  form.addEventListener('change',event=>{
    if(event.target!==form.elements.checkedPhoto) updatePhotoForm();
    if(event.target===form.elements.start||event.target===form.elements.end) {
      form.querySelector('.photo-term-summary').textContent='学期日期 · '+form.elements.start.value+' 至 '+form.elements.end.value;
    }
  });
  form.addEventListener('focusin',event=>{
    const card=event.target.closest('.photo-course'), ids=card?.dataset.lines.split(' ')||[];
    form.querySelectorAll('[data-photo-box]').forEach(box=>box.classList.toggle('highlight',ids.includes(box.dataset.photoBox)));
  });
  form.querySelector('.add-photo-course').addEventListener('click',()=>{
    const entries=form.querySelector('.photo-entries');
    if(entries.children.length>=500) return;
    courseEditor.open=true;
    entries.insertAdjacentHTML('beforeend',photoCard(emptyPhotoCourse(),entries.children.length));
    updatePhotoForm();
    entries.lastElementChild.elements.courseName.focus();
  });
  const {pending,uncertain,missingTime}=updatePhotoForm();
  courseEditor.open=pending>0||uncertain>0||!form.querySelector('.photo-course');
  timeEditor.open=missingTime>0;
}

const photoProgress=document.querySelector('#photo-progress');
window.androidPhotoProgress=()=>{ photoProgress.hidden=false; };
window.androidSchedulePhoto=(payload,error)=>{
  photoProgress.hidden=true;
  photoRequested=false;
  if(!payload) { if(error) message(error); return; }
  const {lines,courses,periods,layout}=PhotoTimetable.parse(Array.isArray(payload.lines)?payload.lines:[]);
  const preview=/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(payload.preview)?payload.preview:'';
  const current=M.active(data,M.today(),false)||data.tables[0];
  const {start,end,label}=photoTermDates(lines,current);
  const settings=formGroup('学期设置',[
    textField('name','新课程表名称','照片导入的课程表',true),
    dayField('start','开始日期',start),dayField('end','结束日期',end),
    select('parity','第 1 周',[['odd','单周'],['even','双周']],current?.parity||'odd')
  ]);
  const boxes=lines.map(p=>'<rect data-photo-box="'+p.id+'" x="'+p.x+'" y="'+p.y+'" width="'+p.w+'" height="'+p.h+'"/>').join('');
  modal('核对照片课表',()=>'<div class="photo-review">'
    +'<p class="info">'+(layout?'对照原图浏览每天的课程和时间。':'表头识别不完整，请补全课程的位置和时间。')+'</p>'
    +(preview?'<details class="photo-preview"><summary>查看原照片</summary><div><img src="'+preview+'" alt="所选课程表照片"><svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">'+boxes+'</svg></div></details>':'')
    +'<p class="info photo-review-status" aria-live="polite"></p><div class="photo-summary"></div>'
    +'<details class="photo-edit-courses"><summary>修改或补录课程</summary><div class="photo-entries">'+courses.map(photoCard).join('')+'</div>'
    +'<button type="button" class="secondary add-photo-course">补录漏识别的课程</button></details>'
    +'<details class="photo-edit-times"><summary>修改节次时间</summary>'
    +[...Array.from({length:30},(_,i)=>i+1),...photoExtraPeriods.map(([id])=>id)].map(i=>photoTimeRow(i,periods.get(i))).join('')+'</details>'
    +'<details><summary class="photo-term-summary">学期日期 · '+start+' 至 '+end+'（'+label+'）</summary>'+settings+'</details>'
    +group(checkbox('checkedPhoto','我已对照照片核对课程、位置、时间和漏识别项',false))+'</div>',
    savePhotoReview,'确认导入',wirePhotoReview);
};
sheet.addEventListener('close',()=>{
  if(!sheet.open&&sheet.querySelector('.photo-review')) sheet.textContent='';
});
