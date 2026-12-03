/* Android port of The Dreamer by Suyutao, Apache-2.0. */
(function (root) {
  'use strict';
  const names = ['subjects','exams','collections','practices','groups','templates','courses','tables','periods','slots','overrides'];
  const days = ['星期一','星期二','星期三','星期四','星期五','星期六','星期日'];
  const pad = n => String(n).padStart(2, '0');
  const iso = d => String(d.getFullYear()).padStart(4,'0')+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const today = () => iso(new Date());
  const date = s => new Date(s+'T12:00:00');
  const validDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && iso(date(s)) === s;
  const shift = (s, n) => { const d=date(s); d.setDate(d.getDate()+n); return iso(d); };
  const weekday = s => ((date(s).getDay()+6)%7)+1;
  const monday = s => shift(s, 1-weekday(s));
  const dayNumber = s => Date.parse(s+'T00:00:00Z') / 86400000;
  function* datesBetween(first,last) {
    if(!validDate(first)||!validDate(last)||first>last)return;
    for(let day=first;;day=shift(day,1)){
      yield day;
      if(day===last)break;
    }
  }
  const hm = n => pad(Math.floor(n/60))+':'+pad(n%60);
  const minute = value => {
    const match = String(value).match(/(?:^|[.T])(\d{1,2}):(\d\d)(?::\d\d)?$/);
    return match && Number(match[1])<24 && Number(match[2])<60 ? Number(match[1])*60+Number(match[2]) : -1;
  };
  const at = (s,n) => new Date(s+'T'+hm(n)+':00').getTime();
  const id = () => {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    const hex = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
    return hex.replace(/[xy]/g, c => ((Math.random()*16 | 0) & (c==='x'?15:3) | (c==='x'?0:8)).toString(16));
  };
  const fresh = () => Object.assign({version:1,onboarded:false},Object.fromEntries(names.map(k=>[k,[]])));
  const clone = v => JSON.parse(JSON.stringify(v));
  const load = raw => {
    if (!raw) return fresh();
    const data=JSON.parse(raw);
    if (data.version!==1 || names.some(k=>!Array.isArray(data[k]))) throw Error('无法读取学习数据');
    return data;
  };
  const get = (data,key,id) => data[key].find(row=>row.id===id);
  const related = (data,key,field,value) => data[key].filter(row=>row[field]===value);
  const put = (data,key,values) => {
    const row = {id:id(),...values};
    const i=data[key].findIndex(r=>r.id===row.id);
    if(i<0) data[key].push(row); else data[key][i]=row;
    return row;
  };
  function remember(data,key,values) {
    const original=values.id && get(data,key,values.id);
    const now=new Date().toISOString();
    return put(data,key,{...original,...values,createdAt:original?.createdAt||now,updatedAt:now});
  }
  function remove(data,key,value) {
    data[key]=data[key].filter(row=>row.id!==value);
    const cascade = (child,field) => related(data,child,field,value).forEach(row=>remove(data,child,row.id));
    const unlink = (child,field) => related(data,child,field,value).forEach(row=>{row[field]='';});
    switch(key) {
      case 'subjects':
        cascade('exams','subject'); cascade('collections','subject'); cascade('practices','subject'); cascade('templates','subject');
        unlink('courses','subject'); break;
      case 'collections': cascade('practices','collection'); break;
      case 'groups': unlink('exams','group'); break;
      case 'tables': cascade('periods','table'); cascade('slots','table'); cascade('overrides','table'); break;
      case 'periods': cascade('slots','period'); break;
      case 'slots': cascade('overrides','slot'); break;
      case 'courses': unlink('slots','course'); unlink('overrides','course'); break;
    }
  }
  function active(data,day,strict) {
    const spanning=data.tables.filter(t=>t.start<=day&&t.end>=day).sort((a,b)=>b.start.localeCompare(a.start));
    const current=(strict?spanning:data.tables).find(t=>t.current);
    return current || spanning[0];
  }
  function parity(table,day) {
    const week=Math.floor((dayNumber(monday(day))-dayNumber(monday(table.start)))/7);
    return (week%2===0)===(table.parity!=='even')?'oddWeeks':'evenWeeks';
  }
  function lessonIndex(data,table) {
    const periods=new Map(related(data,'periods','table',table.id).map(p=>[p.id,p]));
    const courses=new Map(data.courses.map(c=>[c.id,c]));
    const slots=Array.from({length:8},()=>[]);
    for(const slot of related(data,'slots','table',table.id))slots[slot.weekday]?.push(slot);
    const adjustments=new Map();
    for(const change of related(data,'overrides','table',table.id)){
      if(!adjustments.has(change.date))adjustments.set(change.date,[]);
      adjustments.get(change.date).push(change);
    }
    return {periods,courses,slots,adjustments};
  }
  function lessons(data,table,day,index) {
    if (!table || !validDate(day) || day<table.start || day>table.end) return [];
    const lookup=index||lessonIndex(data,table);
    const changes=lookup.adjustments.get(day)||[];
    const slots=new Map();
    const extra=[];
    for(const change of changes){
      if(change.action==='add') extra.push(change);
      else if(!slots.has(change.slot))slots.set(change.slot,change);
    }
    const week=parity(table,day);
    const items=[];
    for (const slot of lookup.slots[weekday(day)]) {
      if (slot.repeat!=='weekly'&&slot.repeat!==week) continue;
      const period=lookup.periods.get(slot.period);
      if (!period) continue;
      const change=slots.get(slot.id);
      if (change?.action==='cancel') continue;
      items.push(makeLesson(lookup.courses,day,slot,period,change));
    }
    for(const change of extra)items.push(makeLesson(lookup.courses,day,null,null,change));
    return items.sort((a,b)=>a.start-b.start||a.end-b.end||a.name.localeCompare(b.name));
  }
  function makeLesson(courses,day,slot,period,change) {
    const course=courses.get(change?.course || slot?.course);
    return {
      id:change?.id || slot.id, slot:slot?.id||'', date:day, name:course?.name || '未关联课程',
      icon:course?.icon || 'book.closed', teacher:slot?.teacher||'', location:slot?.location||'',
      subject:course?.subject||'', start:change?.start ?? period?.start, end:change?.end ?? period?.end,
      reminder:slot?.reminder||false, lead:slot?.lead||0, export:slot?.export||false
    };
  }
  const records = (data,kind,field,value) => (field?related(data,kind,field,value):data[kind]).slice().sort((a,b)=>b.date.localeCompare(a.date));
  const mean = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : 0;
  const percent = e => e.total>0 ? 100*e.score/e.total : 0;
  function stats(exams) {
    const ordered=exams.slice().sort((a,b)=>a.date.localeCompare(b.date));
    const early=mean(ordered.slice(0,3).map(percent));
    const late=mean(ordered.slice(-3).map(percent));
    return {count:ordered.length, average:mean(ordered.map(x=>x.score)), improvement:ordered.length>=6&&early>0?(late-early)/early*100:0};
  }
  function copyTable(data,source,name) {
    const p=new Map(),s=new Map();
    const table=remember(data,'tables',{...source,id:id(),name,current:false});
    for(const row of related(data,'periods','table',source.id))
      p.set(row.id,remember(data,'periods',{...row,id:id(),table:table.id}).id);
    for(const row of related(data,'slots','table',source.id))
      s.set(row.id,remember(data,'slots',{...row,id:id(),table:table.id,period:p.get(row.period),export:false}).id);
    for(const row of related(data,'overrides','table',source.id))
      remember(data,'overrides',{...row,id:id(),table:table.id,slot:s.get(row.slot)||''});
    return table;
  }
  const archiveDate = d => new Date(d+'T00:00:00').toISOString().replace('.000Z','Z');
  function exportTimetable(data,table) {
    const periods=related(data,'periods','table',table.id);
    const slots=related(data,'slots','table',table.id).filter(s=>get(data,'courses',s.course)&&get(data,'periods',s.period));
    const overrides=related(data,'overrides','table',table.id).filter(o=>o.action==='add'||slots.some(s=>s.id===o.slot));
    const courses=new Set([...slots,...overrides].map(s=>s.course).filter(Boolean));
    return {
      version:1,name:table.name,startDate:archiveDate(table.start),endDate:archiveDate(table.end),localStartDate:table.start,localEndDate:table.end,firstWeekParity:table.parity,
      courses:[...courses].map(key=>get(data,'courses',key)).filter(Boolean).map(c=>({id:c.id,name:c.name,systemImage:c.icon,subjectName:get(data,'subjects',c.subject)?.name})),
      periods:periods.map(p=>({id:p.id,orderIndex:p.order,name:p.name,startMinute:p.start,endMinute:p.end})),
      schedules:slots.map(s=>({id:s.id,weekday:s.weekday,repeatRule:s.repeat,teacher:s.teacher,location:s.location,exportsToCalendar:s.export,reminderEnabled:s.reminder,reminderLeadMinutes:s.lead,courseID:s.course,periodID:s.period})),
      overrides:overrides.map(o=>({date:archiveDate(o.date),localDate:o.date,action:o.action,scheduleID:o.slot||undefined,replacementCourseID:o.course||undefined,replacementStartMinute:o.start??undefined,replacementEndMinute:o.end??undefined}))
    };
  }
  const ARCHIVE_LIMIT=5000;
  const text = (value,max=180) => typeof value==='string' ? value.trim().slice(0,max) : '';
  const clockValid = (a,b) => Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&b<1440&&a<b;
  function importTimetable(data,archive) {
    if (!archive || archive.version!==1 || !['courses','periods','schedules','overrides'].every(k=>Array.isArray(archive[k])&&archive[k].length<ARCHIVE_LIMIT))
      throw Error('不支持的课程表文件');
    const toLocal=value=>{
      if(typeof value!=='string')return '';
      if(/^\d{4}-\d\d-\d\d$/.test(value))return value;
      return /^\d{4}-\d\d-\d\dT/.test(value) && validDate(value.slice(0,10)) ? iso(new Date(value)) : '';
    };
    const start=toLocal(archive.localStartDate??archive.startDate), end=toLocal(archive.localEndDate??archive.endDate);
    if(!validDate(start)||!validDate(end)||end<start||dayNumber(end)-dayNumber(start)>1100) throw Error('课程表日期范围无效');
    const name=text(archive.name)||'导入的课程表';
    let unique=name, counter=2;
    while(data.tables.some(t=>t.name===unique)) unique=name+' ('+counter+++')';
    const copy=clone(data), courses=new Map(), periods=new Map(), slots=new Map();
    const table=remember(copy,'tables',{name:unique,start,end,parity:archive.firstWeekParity==='even'?'even':'odd',current:!copy.tables.length});
    for(const c of archive.courses) {
      if(!c?.id||courses.has(c.id)||!text(c.name)) throw Error('课程信息无效');
      const item=copy.courses.find(x=>x.name===text(c.name))||remember(copy,'courses',{name:text(c.name),icon:text(c.systemImage)||'book.closed',subject:copy.subjects.find(s=>s.name===c.subjectName)?.id||''});
      courses.set(c.id,item.id);
    }
    for(const p of archive.periods) {
      if(!p?.id||periods.has(p.id)||!clockValid(p.startMinute,p.endMinute)) throw Error('节次时间无效');
      periods.set(p.id,remember(copy,'periods',{table:table.id,name:text(p.name)||'节次',order:Number.isInteger(p.orderIndex)?p.orderIndex:periods.size+1,start:p.startMinute,end:p.endMinute}).id);
    }
    for(const s of archive.schedules) {
      if(!s?.id||slots.has(s.id)||!courses.has(s.courseID)||!periods.has(s.periodID)||!Number.isInteger(s.weekday)||s.weekday<1||s.weekday>7) throw Error('课程安排无效');
      slots.set(s.id,remember(copy,'slots',{
        table:table.id,weekday:s.weekday,repeat:['oddWeeks','evenWeeks'].includes(s.repeatRule)?s.repeatRule:'weekly',
        teacher:text(s.teacher),location:text(s.location),course:courses.get(s.courseID),period:periods.get(s.periodID),
        export:false,reminder:s.reminderEnabled===true,lead:Number.isInteger(s.reminderLeadMinutes)?Math.min(120,Math.max(0,s.reminderLeadMinutes)):0
      }).id);
    }
    for(const o of archive.overrides) {
      const day=toLocal(o?.localDate??o?.date), action=o?.action, slot=slots.get(o?.scheduleID)||'', course=courses.get(o?.replacementCourseID)||'';
      if(!validDate(day)||day<start||day>end||!['cancel','replace','add'].includes(action)||(action==='add'?!course:!slot))
        throw Error('日期调整无效');
      const a=o.replacementStartMinute, b=o.replacementEndMinute;
      if((action==='add'||a!=null||b!=null)&&!clockValid(a,b)) throw Error('日期调整的时间无效');
      remember(copy,'overrides',{table:table.id,date:day,action,slot,course,start:a??null,end:b??null});
    }
    return {data:copy,table};
  }
  function externalArchive(parsed,filename,reference) {
    if (parsed?.version===1 && Array.isArray(parsed.periods)) return parsed;
    const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
    const blackboard=[...weekdays,'Temp'].some(k=>Array.isArray(parsed?.[k]));
    if (!blackboard && (!Array.isArray(parsed?.subjects)||!Array.isArray(parsed?.schedules))) throw Error('无法识别课程表格式');
    if (!blackboard && parsed.version!=null && parsed.version!==1) throw Error('不支持该版本的 CSES 课程表');
    const archive={version:1,name:filename.replace(/\.[^.]+$/,'')||'导入的课程表',startDate:reference?.start||today(),endDate:reference?.end||shift(today(),180),firstWeekParity:reference?.parity||'odd',courses:[],periods:[],schedules:[],overrides:[]};
    const courseByName=new Map(), periodByTime=new Map();
    const append=(key,value)=>{
      if(archive[key].length>=ARCHIVE_LIMIT-1)throw Error('课程表包含过多项目');
      archive[key].push(value);
    };
    const course=(value) => {
      const name=text(value)||'课程';
      let c=courseByName.get(name);
      if(!c) { c={id:id(),name,systemImage:'book.closed'}; append('courses',c); courseByName.set(name,c); }
      return c.id;
    };
    const add=(weekday,repeat,name,startTime,endTime,teacher='',location='',reminder=false)=>{
      const start=minute(startTime),end=minute(endTime);
      if(!clockValid(start,end)) throw Error('不正确的课程时间');
      const timeKey=start+':'+end;
      let period=periodByTime.get(timeKey);
      if(!period) {
        const order=archive.periods.length+1;
        period={id:id(),orderIndex:order,name:'第 '+order+' 节',startMinute:start,endMinute:end};
        append('periods',period);
        periodByTime.set(timeKey,period);
      }
      append('schedules',{id:id(),weekday,repeatRule:repeat,courseID:course(name),periodID:period.id,teacher,location,reminderEnabled:reminder,reminderLeadMinutes:0});
    };
    if (blackboard) {
      weekdays.forEach((k,i)=>(parsed[k]||[]).forEach(x=>add(i+1,'weekly',x.Subject,x.StartTime,x.EndTime,'','',x.IsStrongClassOverNotificationEnabled)));
      const tempDay=today()>=archive.startDate&&today()<=archive.endDate?today():archive.startDate;
      for(const x of parsed.Temp||[]) append('overrides',{date:tempDay,action:'add',replacementCourseID:course(x.Subject),replacementStartMinute:minute(x.StartTime),replacementEndMinute:minute(x.EndTime)});
    } else {
      const metadata=new Map();
      for(const s of parsed.subjects){course(s.name);if(!metadata.has(s.name))metadata.set(s.name,s);}
      for(const s of parsed.schedules) {
        const weeks=String(s.weeks??'all').toLowerCase();
        const repeat=weeks==='odd'?'oddWeeks':weeks==='even'?'evenWeeks':'weekly';
        for(const x of s.classes||[]) {
          const meta=metadata.get(x.subject);
          add(s.enable_day,repeat,x.subject,x.start_time,x.end_time,meta?.teacher||'',meta?.room||'');
        }
      }
    }
    return archive;
  }
  function upcoming(data,table,clock) {
    if(!table || !related(data,'slots','table',table.id).some(s=>s.reminder)) return [];
    const now=clock.getTime(), first=iso(clock), out=[];
    const index=lessonIndex(data,table);
    for(const day of datesBetween(first<table.start?table.start:first,table.end)) for(const item of lessons(data,table,day,index)) {
      if(!item.reminder) continue;
      const start=at(item.date,item.start)-item.lead*60000, end=at(item.date,item.end);
      if(start>now) out.push({key:item.id+'-'+item.date+'-in',when:start,title:item.name,body:(item.lead?item.lead+' 分钟后上课':'现在上课')+(item.location?' · '+item.location:'')});
      if(end>now) out.push({key:item.id+'-'+item.date+'-out',when:end,title:item.name,body:'下课时间到了'});
    }
    return out.sort((a,b)=>a.when-b.when);
  }
  const api={fresh,load,clone,id,iso,today,validDate,shift,datesBetween,weekday,monday,dayNumber,days,hm,minute,at,get,related,remember,remove,active,parity,lessonIndex,lessons,records,mean,percent,stats,copyTable,exportTimetable,importTimetable,externalArchive,upcoming};
  if (typeof module!=='undefined') module.exports=api;
  else root.Dreamer=api;
})(globalThis);
