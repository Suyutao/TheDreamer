'use strict';
const monthDay=s=>s.slice(5,10).replace(/^0/,'').replace('-0','/').replace('-','/');
function dataset(subjectId,days){
  const from=days?M.shift(M.today(),-days):'';
  return M.records(data,'exams').filter(e=>(!subjectId||e.subject===subjectId)&&(!from||e.date.slice(0,10)>=from));
}
function chart(type,rows,config={}) {
  if(!rows.length) return empty(type==='line'?'trend':type,'暂无数据','添加考试记录后可查看图表。');
  const {percent=false,series=false}=config;
  const hasLimit=!['heat','pie'].includes(type)&&rows.length>100;
  const plotted=(hasLimit?rows.slice(0,100):rows.slice()).reverse();
  const ids=[...new Set(plotted.map(e=>e.subject))];
  const color=id=>palette[ids.indexOf(id)%palette.length];
  const seriesColor=key=>key==='mine'?'#007aff':key==='average'?'#ff9500':'#30a46c';
  const css=(title,content,legend='')=>'<figure class="chart"><svg viewBox="0 0 350 188" role="img" aria-label="'+esc(title)+'">'+content+'</svg>'+legend+(hasLimit?'<p class="info">显示最近 100 条记录</p>':'')+'</figure>';
  const legend=items=>'<div class="legend">'+items.map(([c,label])=>'<span><i style="--swatch:'+c+'"></i>'+esc(label)+'</span>').join('')+'</div>';
  const subjectLegend=()=>legend(ids.map(id=>[color(id),subjectName(id)]));
  const score=e=>percent?M.percent(e):e.score;
  const point=(e,description)=>' tabindex="0" role="button" aria-label="'+esc(description||e.name+' '+formatScore(e))+'"'+action(()=>go('record',{kind:'exams',id:e.id}))+'><title>'+esc(description||e.name+' '+formatScore(e))+'</title>';
  if(type==='pie'){
    const parts=ids.map(id=>({id,sum:plotted.filter(e=>e.subject===id).reduce((a,x)=>a+x.score,0)}));
    const total=parts.reduce((a,p)=>a+p.sum,0);
    if(total<=0)return empty('pie','暂无占比','所有考试的得分为 0。');
    let offset=0;
    const arcs=parts.map(p=>{
      const length=p.sum/total*100;
      const svg='<circle cx="175" cy="94" r="65" pathLength="100" stroke-width="35" stroke-linecap="butt" stroke="'+color(p.id)+'" stroke-dasharray="'+length+' '+(100-length)+'" stroke-dashoffset="'+(-offset)+'" transform="rotate(-90 175 94)"><title>'+esc(subjectName(p.id)+' '+num(length)+'%')+'</title></circle>';
      offset+=length;return svg;
    }).join('');
    return css('科目得分占比',arcs+'<text x="175" y="91" text-anchor="middle">总分</text><text x="175" y="111" text-anchor="middle" style="font-size:18px">'+num(total)+'</text>',legend(parts.map(p=>[color(p.id),subjectName(p.id)+' '+num(p.sum/total*100)+'%'])));
  }
  if(type==='heat'){
    const perDay=new Map();
    for(const e of plotted){const day=e.date.slice(0,10);if(!perDay.has(day))perDay.set(day,[]);perDay.get(day).push(e);}
    const end=plotted[plotted.length-1].date.slice(0,10), start=M.shift(M.monday(end),-112);
    let cells='';
    for(let d=0;d<119;d++){
      const day=M.shift(start,d), entries=perDay.get(day)||[];
      const rate=M.mean(entries.map(M.percent));
      const fill=entries.length?'rgba(0,122,255,'+(.25+.75*Math.max(0,Math.min(100,rate))/100)+')':'var(--control)';
      cells+='<rect x="'+(19+19*Math.floor(d/7))+'" y="'+(15+19*(d%7))+'" width="15" height="15" rx="3" fill="'+fill+'" stroke="none"'+(entries.length?point(entries[entries.length-1],zhDate(day)+' · '+num(rate)+'%'):'><title>'+esc(zhDate(day)+' · 无记录')+'</title>')+'</rect>';
    }
    return css('考试得分率热力图',cells+'<text x="19" y="161">'+esc(monthDay(start))+'</text><text x="337" y="161" text-anchor="end">'+esc(monthDay(end))+'</text>',legend([['rgba(0,122,255,.35)','较低得分率'],['#007aff','较高得分率']]));
  }
  const rawMax=type==='scatter'?Math.max(...plotted.map(e=>e.total)):Math.max(...plotted.map(e=>Math.max(e.total,e.score)));
  const ceiling=percent?100:Math.max(10,Math.ceil(rawMax/20)*20);
  const y=v=>145-126*v/ceiling;
  const epoch=e=>new Date(e.date).getTime();
  const oldest=epoch(plotted[0]),newest=epoch(plotted[plotted.length-1]);
  const x=(e,i)=>type==='scatter'?38+(e.total/ceiling)*295:type==='bar'?38+(i+.5)*295/plotted.length:
    oldest===newest?185:38+295*(epoch(e)-oldest)/(newest-oldest);
  let draw='';
  for(let i=0;i<=4;i++){
    const v=ceiling*i/4, ym=y(v);
    draw+='<path d="M37 '+ym+'H337" stroke="var(--line)" stroke-width="1"/><text x="32" y="'+(ym+3)+'" text-anchor="end">'+num(v)+(percent?'%':'')+'</text>';
  }
  if (type==='bar') {
    const width=Math.min(29,251/plotted.length);
    plotted.forEach((e,i)=>{
      const top=y(score(e));
      draw+='<rect x="'+(x(e,i)-width/2)+'" y="'+Math.min(144,top)+'" width="'+width+'" height="'+Math.max(1,145-top)+'" rx="3" stroke="none" fill="'+color(e.subject)+'"'+point(e)+'</rect>';
    });
  } else {
    if(type==='line') for(const id of ids){
      const entries=plotted.filter(e=>e.subject===id);
      const lines=series?[['mine',score],['average',e=>e.classRank?.average??null],['median',e=>e.classRank?.median??null]]:[['mine',score]];
      for(const [kind,fn] of lines) {
        const positions=entries.flatMap(e=>{const v=fn(e);return v==null?[]:[[x(e),y(kind==='mine'||!percent?v:100*v/e.total)]];});
        if(positions.length<2)continue;
        let d='M'+positions[0].join(' ');
        for(let i=1;i<positions.length;i++) {
          const [a,b]=positions[i-1], [c,dest]=positions[i], center=(a+c)/2;
          d+=' C'+center+' '+b+' '+center+' '+dest+' '+c+' '+dest;
        }
        draw+='<path d="'+d+'" stroke="'+(series?seriesColor(kind):color(id))+'" stroke-width="2.1"'+(kind==='mine'?'':' stroke-dasharray="4 3"')+'/>';
      }
    }
    plotted.forEach((e,i)=>{draw+='<circle cx="'+x(e,i)+'" cy="'+y(score(e))+'" r="4.6" fill="'+(series?seriesColor('mine'):color(e.subject))+'" stroke="var(--card)" stroke-width="1"'+point(e)+'</circle>';});
  }
  const xLabels=type==='scatter'?['0',num(ceiling/2),num(ceiling)+' 满分']:
    oldest===newest?['',monthDay(plotted[0].date),'']:[monthDay(plotted[0].date),'',monthDay(plotted[plotted.length-1].date)];
  draw+=xLabels.map((label,i)=>'<text x="'+[38,185,337][i]+'" y="165" text-anchor="'+['start','middle','end'][i]+'">'+esc(label)+'</text>').join('');
  return css(chartNames[type]||'成绩趋势',draw,series?legend([['#007aff','我的成绩'],['#ff9500','班级平均分'],['#30a46c','班级中位分']]):subjectLegend());
}
const rangeOptions=[[7,'最近一周'],[30,'最近一月'],[90,'最近三月'],[0,'全部时间']];
function changeAnalysisRange(range) {
  if(state.range===range) return;
  const previous=app.querySelector('.segments-sliding .segment-highlight');
  const from=previous.getBoundingClientRect().left-previous.parentElement.parentElement.getBoundingClientRect().left;
  const restoreFocus=!!app.querySelector('.segments-sliding button:focus');
  state.range=range;
  rerender();
  const selected=app.querySelector('.segments-sliding .sel');
  if(restoreFocus) selected.focus({preventScroll:true});
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const highlight=selected.querySelector('.segment-highlight');
  if(typeof highlight.animate!=='function') return;
  const to=highlight.getBoundingClientRect().left-selected.parentElement.getBoundingClientRect().left;
  highlight.animate([{transform:'translateX('+(from-to)+'px)'},{transform:'none'}],
    {duration:200,easing:'cubic-bezier(.22,.75,.25,1)'});
}
pages.analysis=()=>{
  const exams=dataset('',state.range);
  const selected=subject(state.analysisSubject)?.id||'';
  const comparison=exams.filter(e=>!selected||e.subject===selected);
  const values=M.stats(exams);
  const stats=section('总体概览',row('考试次数',{value:String(values.count)})+row('平均分',{value:exams.length?num(values.average):'—'})+row('提升率',{value:num(values.improvement)+'%'}));
  const rank=subjectsSorted().map(s=>[s,exams.filter(e=>e.subject===s.id)]).filter(x=>x[1].length)
    .sort((a,b)=>M.mean(b[1].map(M.percent))-M.mean(a[1].map(M.percent)));
  const comparisonView=section('科目表现',(data.subjects.length?row('科目',{value:subject(state.analysisSubject)?.name||'全部',click:()=>choose('科目',options('subjects','全部').map(([id,name])=>[name,()=>{state.analysisSubject=id;rerender();},'book']))}):'')+
    (comparison.length?chart('bar',comparison,{percent:true})+rank.map(([s,e])=>row(s.name,{value:num(M.mean(e.map(M.percent)))+'%',icon:rowIcon(s)})).join(''):empty('bar','暂无数据','当前时间范围内没有考试数据')));
  return ['数据分析',section('时间范围',segments(rangeOptions,state.range,changeAnalysisRange,true))+stats+comparisonView+
    section('成绩趋势',exams.length?chart('line',exams,{percent:true}):empty('trend','暂无趋势数据','添加考试记录后可查看成绩变化。'))+
    section('详细数据',exams.length?exams.slice(0,10).map(e=>recordRow(e)).join(''):'<p class="info">暂无考试记录</p>')];
};
pages.chart=({type,subject:id='',range=0,percent=false,series=false})=>{
  const rows=dataset(id,range);
  const change=patch=>{Object.assign(state.args,patch);rerender();};
  const controls=row('科目',{value:subject(id)?.name||'全部',click:()=>choose('选择科目',options('subjects','全部').map(([id,name])=>[name,()=>change({subject:id}),'book']))})+
    row('时间范围',{value:rangeOptions.find(x=>x[0]===range)?.[1]||'全部时间',click:()=>choose('时间范围',rangeOptions.map(([range,label])=>[label,()=>change({range}),'clock']))})+
    (['line','bar'].includes(type)?row('显示方式',{value:percent?'得分率':'实际分数',click:()=>change({percent:!percent})}):'')+
    (type==='line'&&id?row('班级分数',{value:series?'显示':'隐藏',click:()=>change({series:!series})}):'');
  return [chartNames[type]||'图表',section('图表选项',controls)+section('',chart(type,rows,{percent,series:series&&!!id}))+
    section('考试记录',rows.slice(0,20).map(e=>recordRow(e)).join('')||'<p class="info">暂无考试记录</p>')];
};
pages.trend=()=>{
  if(!state.trendIds)state.trendIds=new Set(subjectsSorted().slice(0,3).map(s=>s.id));
  const choices=subjectsSorted().map(s=>row(s.name,{icon:rowIcon(s),value:state.trendIds.has(s.id)?'✓':'',click:()=>{
    if(state.trendIds.has(s.id))state.trendIds.delete(s.id);else state.trendIds.add(s.id);rerender();
  },chevron:false})).join('');
  const custom=state.trendRange==='custom';
  const pickCustom=()=>modal('自定义日期范围',()=>formGroup('',[
    dayField('from','开始日期',state.from||M.shift(M.today(),-30)),dayField('to','结束日期',state.to||M.today())
  ]),v=>{if(!M.validDate(v.from)||!M.validDate(v.to)||v.from>v.to)throw Error('日期范围无效');state.from=v.from;state.to=v.to;state.trendRange='custom';close();rerender();},'应用');
  const rows=dataset('',custom?0:Number(state.trendRange)).filter(e=>state.trendIds.has(e.subject)&&(!custom||e.date.slice(0,10)>=state.from&&e.date.slice(0,10)<=state.to));
  return ['趋势分析',section('选择科目',choices||'<p class="info">暂无科目</p>')+
    section('时间范围',segments([['','全部'],['30','近30天'],['90','近90天'],['custom','自定义']],state.trendRange,v=>{if(v==='custom')pickCustom();else{state.trendRange=v;rerender();}})+
      (custom?row('自定义区间',{value:monthDay(state.from)+' – '+monthDay(state.to),click:pickCustom}):''))+
    section('成绩趋势',chart('line',rows,{percent:true}))+
    section('科目表现',subjectsSorted().filter(s=>state.trendIds.has(s.id)).map(s=>{const records=rows.filter(e=>e.subject===s.id);return row(s.name,{icon:rowIcon(s),detail:records.length+' 次考试',value:records.length?num(M.mean(records.map(M.percent)))+'%':'—'});}).join('')||'<p class="info">请选择科目</p>')];
};
pages.settings=()=>['设置',section('数据管理',
  row('科目管理',{icon:'book',detail:'添加、编辑和排序科目',click:()=>go('subjects')})+
  row('考试组管理',{icon:'layers',detail:'管理联考和考试组',click:()=>go('groups')})+
  row('模板管理',{icon:'doc',click:()=>go('templates')}))+
  section('调试功能',row('调试设置',{icon:'gear',detail:'清除数据、调试信息等',click:()=>go('debug')}))+
  section('关于',row('关于 The Dreamer',{icon:'info',detail:'查看详细信息、许可证和贡献指南',click:()=>go('about')})+
    row('重新查看引导',{icon:'cap',detail:'重新体验应用介绍和功能说明',click:()=>{state.intro=0;render();}})+
    row('版本信息',{detail:'由学生打造，为学生服务',value:'1.1.0'}))];
pages.about=()=>['关于 The Dreamer','<div class="detail-hero"><img src="icon.png" width="71" height="71" alt=""><h2>The Dreamer</h2><p class="muted">由学生打造，为学生服务</p></div>'+
  section('项目',row('原作者',{value:'Suyutao'})+row('GitHub',{icon:'share',click:()=>openLink('https://github.com/Suyutao/TheDreamer')})+
    row('贡献指南',{icon:'doc',click:()=>openLink('https://github.com/Suyutao/TheDreamer/blob/main/CONTRIBUTING_zh.md')}))+
  section('许可',row('Apache License 2.0',{icon:'doc',click:()=>go('license',{type:'apache'})})+
    row('版权声明',{icon:'doc',click:()=>go('license',{type:'notice'})})+
    row('js-yaml 许可',{icon:'doc',click:()=>go('license',{type:'third'})})+
    row('PaddleOCR 模型许可',{icon:'doc',click:()=>go('license',{type:'paddle'})})+
    row('ONNX Runtime 许可',{icon:'doc',click:()=>go('license',{type:'onnx'})})+
    row('ONNX Runtime 第三方声明',{icon:'doc',click:()=>go('license',{type:'onnxNotices'})}))];
const licenseTypes={apache:['Apache License 2.0','LICENSE.txt'],notice:['版权声明','NOTICE.txt'],third:['js-yaml 许可','LICENSE-js-yaml.txt'],
  paddle:['PaddleOCR 模型许可','ocr/PaddleOCR-LICENSE.txt'],
  onnx:['ONNX Runtime 许可','ocr/ONNXRuntime-LICENSE.txt'],
  onnxNotices:['ONNX Runtime 第三方声明','ocr/ONNXRuntime-ThirdPartyNotices.txt']};
pages.license=({type})=>{
  const [title,path]=licenseTypes[type]||licenseTypes.apache;
  return [title,section('',row('查看完整文本',{icon:'doc',click:()=>{
    if(window.DreamerAndroid)modal(title,()=>'<pre>'+esc(DreamerAndroid.licenseText(path))+'</pre>');
    else {
      const project=type==='paddle'?'PaddlePaddle/PaddleOCR':type.startsWith('onnx')?'microsoft/onnxruntime':'Suyutao/TheDreamer';
      const filename=type==='notice'?'NOTICE.md':type==='onnxNotices'?'ThirdPartyNotices.txt':'LICENSE';
      openLink('https://github.com/'+project+'/blob/main/'+filename);
    }
  }}))];
};
function repairData() {
  let repaired=0;
  update(next=>{
    for(const e of next.exams){
      const s=M.get(next,'subjects',e.subject);
      if(!s)continue;
      if(e.score>e.total&&e.total>=0){[e.score,e.total]=[e.total,e.score];repaired++;}
      if(e.total<=0&&s.total>=e.score){e.total=s.total;repaired++;}
    }
    for(const k of ['exams','collections','practices','templates']){
      for(const r of next[k].slice())if(!M.get(next,'subjects',r.subject)){M.remove(next,k,r.id);repaired++;}
    }
  });
  message(repaired?'已修复 '+repaired+' 项':'数据检查完成');
}
pages.debug=()=>['调试设置',section('数据修复',row('执行数据修复',{icon:'check',detail:'检查分数和无效数据引用',click:repairData}))+
  section('调试信息',row('科目',{value:String(data.subjects.length)})+row('考试',{value:String(data.exams.length)})+row('练习',{value:String(data.practices.length)})+row('课程表',{value:String(data.tables.length)}))+
  section('危险操作',row('永久删除所有数据',{icon:'trash',detail:'清除本机的学习和课程数据',danger:true,click:()=>modal('永久删除所有数据',()=>'<p class="info">此操作无法撤销。请输入“删除所有数据”进行验证。</p>'+formGroup('',[textField('confirm','验证文本','',true)]),v=>{
    if(v.confirm.trim()!=='删除所有数据')throw Error('验证文本不匹配');
    const next=M.fresh();next.onboarded=true;next.calendarExport=data.calendarExport||{};
    const previous=loadError;loadError='';
    try{save(next,true);}catch(e){loadError=previous;throw e;}
    done('已清空所有数据');
  },'确认删除')}))];
document.body.addEventListener('keydown',e=>{
  if(e.target instanceof SVGElement&&e.target.matches('[data-action]')&&['Enter',' '].includes(e.key)){
    e.preventDefault();const fn=callbacks.get(e.target.dataset.action);fn?.(e);
  }
});
setInterval(()=>{
  if(state.intro>=0||state.page!=='today'||sheet.open||document.hidden)return;
  const now=new Date(),day=M.iso(now),list=M.lessons(data,M.active(data,day,false),day),clock=nowMinute(now);
  const active=list.find(x=>x.start<=clock&&x.end>clock);
  const upcoming=list.filter(x=>x!==active&&x.end>clock);
  if(todayTickKey!==day+'-'+(active?.id||'')+'-'+upcoming.map(x=>x.id).join(',')){rerender();return;}
  const count=app.querySelector('[data-until]'), bar=app.querySelector('[data-start]');
  if(count)count.textContent=M.hm(Math.max(0,Math.ceil((Number(count.dataset.until)-now.getTime())/1000)));
  if(bar)bar.style.width=Math.max(0,Math.min(100,100*(now-bar.dataset.start)/(bar.dataset.end-bar.dataset.start)))+'%';
},1000);
window.androidMessage=message;
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(state.page==='today'&&state.intro<0)rerender();refreshNative();}});
render();
if(app.firstElementChild) window.DreamerAndroid?.interfaceReady?.();
if(loadError)message(loadError);
refreshNative();
