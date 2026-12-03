'use strict';
const repeatLabels={weekly:'每周',oddWeeks:'单周',evenWeeks:'双周'};
const adjustLabels={cancel:'停课',replace:'替换课程',add:'添加课程'};
const iconsForCourse=[['book.closed','书本'],['graduationcap','学士帽'],['function','数学'],['atom','物理'],['flask','化学'],['globe','地球'],['laptopcomputer','计算机'],['music.note','音乐'],['sportscourt','体育'],['pencil','笔']];
const periodsFor=id=>M.related(data,'periods','table',id).sort((a,b)=>a.start-b.start||a.order-b.order);
const slotsFor=id=>M.related(data,'slots','table',id).sort((a,b)=>a.weekday-b.weekday||(resolve('periods',a.period)?.start||0)-(resolve('periods',b.period)?.start||0));
const courseName=id=>resolve('courses',id)?.name||'未关联课程';
const clockRange=(a,b)=>M.hm(a)+'–'+M.hm(b);
const dayOptions=M.days.map((name,i)=>[i+1,name]);
const tableRange=t=>zhDate(t.start)+' – '+zhDate(t.end);
const nowMinute=now=>now.getHours()*60+now.getMinutes()+now.getSeconds()/60;
const lessonButton=(lesson,current=false)=>{
  const start=M.at(lesson.date,lesson.start),end=M.at(lesson.date,lesson.end),now=Date.now();
  const seconds=Math.max(0,Math.ceil((end-now)/1000));
  return '<button class="lesson'+(current?' current':'')+'" type="button"'+action(()=>lessonDetail(lesson))+'>'+
    (current?'<p class="muted">当前</p>':'')+'<div class="line"><span class="name">'+svg(lesson.icon)+esc(lesson.name)+'</span>'+
    (current?'<span class="remaining" data-until="'+end+'">'+M.hm(seconds)+'</span>':'<span class="muted">'+clockRange(lesson.start,lesson.end)+'</span>')+'</div>'+
    (current?'<div class="progress" aria-hidden="true"><span data-start="'+start+'" data-end="'+end+'" style="width:'+Math.max(0,Math.min(100,100*(now-start)/(end-start)))+'%"></span></div><div class="progress-times muted"><span>'+M.hm(lesson.start)+'</span><span>'+M.hm(lesson.end)+'</span></div>':'')+
    '</button>';
};
let todayTickKey='';
pages.today=()=>{
  const day=M.today(), now=new Date(), table=M.active(data,day,false);
  const list=M.lessons(data,table,day), clock=nowMinute(now);
  const current=list.find(x=>x.start<=clock&&x.end>clock);
  const upcoming=list.filter(x=>x!==current&&x.end>clock);
  todayTickKey=day+'-'+(current?.id||'')+'-'+upcoming.map(x=>x.id).join(',');
  let content;
  if(!list.length)content='<div class="center cover">'+empty('calendar','今天没有课程','当前课程表在今天没有安排，去课程表添加吧。',primary(table?'管理课程表':'创建课程表',()=>go('manage')) )+'</div>';
  else if(!current&&!upcoming.length)content='<div class="center cover">'+empty('check','今日课程已结束','今天的课程已经全部完成。',primary('查看课程表',()=>tab('schedule')))+'</div>';
  else {
    const buckets=[['上午',0,720],['中午',720,810],['下午',810,1080],['晚修',1080,1440]];
    content=(current?lessonButton(current,true):'')+buckets.map(([label,start,end])=>{
      const rows=upcoming.filter(x=>x.start>=start&&x.start<end);
      return rows.length?section(label,rows.map(x=>lessonButton(x)).join(''),false):'';
    }).join('');
  }
  return ['今天',content,'',zhDate(day)];
};
function lessonDetail(x) {
  const s=subject(x.subject);
  modal('课程详情',()=>'<div class="detail-hero">'+svg(x.icon)+'<h2>'+esc(x.name)+'</h2><p class="muted">'+clockRange(x.start,x.end)+'</p></div>'+
    section('时间',row('日期',{value:zhDate(x.date)})+row('星期',{value:M.days[M.weekday(x.date)-1]})+
      row('开始',{value:M.hm(x.start)})+row('结束',{value:M.hm(x.end)}))+
    section('详情',(x.teacher?row('教师',{icon:'person',value:x.teacher}):'')+(x.location?row('地点',{icon:'location',value:x.location}):'')+
      (s?row('关联科目',{value:s.name,click:()=>go('subject',{id:s.id})}):'')+
      (x.reminder?row('提醒',{icon:'bell',value:x.lead?'提前 '+x.lead+' 分钟':'上课与下课'}):'')+
      row('添加到系统日历',{icon:'calendar',click:()=>openEvent(x)})));
}
function openEvent(x) {
  if(window.DreamerAndroid)DreamerAndroid.openEvent(x.name,x.location,x.teacher,M.at(x.date,x.start),M.at(x.date,x.end));
  else message('请在 Android 应用中使用系统日历');
}
const pickDay=(title,value,fn)=>modal(title,()=>formGroup('',[dayField('date','日期',value)]),v=>{if(!M.validDate(v.date))throw Error('日期无效');close();fn(v.date);},'确定');
function switchDay(day){if(!M.validDate(day))return;state.day=day;rerender();}
pages.schedule=()=>{
  const date=state.day, start=M.monday(date), now=M.today();
  const week=Array.from({length:7},(_,i)=>M.shift(start,i));
  const table=M.active(data,date,true), list=M.lessons(data,table,date);
  const controls='<div class="schedule-controls">'+tool('back','上一周',()=>switchDay(M.shift(date,-7)))+'<button class="secondary" type="button"'+action(()=>pickDay('选择日期',date,switchDay))+'>'+esc(zhDate(date))+'</button>'+tool('next','下一周',()=>switchDay(M.shift(date,7)))+'</div>';
  const strip='<div class="week">'+week.map((day,i)=>'<button type="button" class="'+(day===date?'sel ':'')+(day===now?'now':'')+'" aria-label="'+zhDate(day)+' '+M.days[i]+'" aria-pressed="'+(day===date)+'"'+action(()=>switchDay(day))+'><span>'+M.days[i].slice(-1)+'</span><strong>'+Number(day.slice(8))+'</strong></button>').join('')+'</div>';
  const weekGrid='<div class="week-grid">'+week.map(day=>{
    const t=M.active(data,day,true);
    const lessons=M.lessons(data,t,day);
    return '<div class="week-cell">'+(lessons.map(x=>'<button type="button"'+action(()=>lessonDetail(x))+'>'+esc(x.name)+'<br><span class="muted">'+clockRange(x.start,x.end)+'</span></button>').join('')||'<p class="info">无课程</p>')+'</div>';
  }).join('')+'</div>';
  const dayCards=table?(list.length?list.map(x=>lessonButton(x)).join(''):empty('calendar','无课程','这一天没有安排课程。')):
    empty('calendar','暂无课程表','创建课程表并添加节次与课程安排。',primary('管理课程与课程表',()=>go('manage')));
  return ['课程表',controls+strip+(innerWidth>=900&&table?weekGrid:'<div class="schedule-day">'+dayCards+'</div>'),
    primary('今天',()=>switchDay(M.today()),true)+tool('tune','管理课程与课程表',()=>go('manage'))];
};
function wireSwipe(){
  const element=app.querySelector('.schedule-day');
  if(!element)return;
  let start=null;
  element.addEventListener('touchstart',e=>{if(e.touches.length===1){const t=e.touches[0];start=[t.clientX,t.clientY];}},{passive:true});
  element.addEventListener('touchend',e=>{
    if(!start)return;
    const t=e.changedTouches[0],dx=t.clientX-start[0],dy=t.clientY-start[1];start=null;
    if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.6)switchDay(M.shift(state.day,dx<0?1:-1));
  },{passive:true});
  element.addEventListener('touchcancel',()=>{start=null;},{passive:true});
}
pages.manage=()=>{
  const tables=section('课程表',row('新建课程表',{icon:'add',click:()=>tableEditor()})+data.tables.slice().sort((a,b)=>b.start.localeCompare(a.start)).map(t=>row(t.name,{icon:'grid',detail:tableRange(t),value:t.current?'当前':'',click:()=>go('table',{id:t.id})})).join(''));
  const courses=section('课程',row('新建课程',{icon:'add',click:()=>courseEditor()})+data.courses.map(c=>row(c.name,{icon:c.icon,detail:M.related(data,'slots','course',c.id).length+' 个安排',click:()=>courseEditor(c)})).join(''));
  const active=M.active(data,M.today(),false)||data.tables[0];
  const imports=photoImportActions().map(([label,click,icon])=>row(label,{click,icon})).join('')+
    row('导入课程表文件',{icon:'folder',detail:'The Dreamer / 黑板贴 JSON，CSES YAML / .cses',click:()=>importSchedule(active?.id)});
  return ['课程管理',tables+courses+section('导入',imports)+(window.DreamerAndroid?section('提醒',row('精确提醒权限',{icon:'bell',click:()=>DreamerAndroid.requestExactReminders()})):'') ,tool('add','添加',()=>choose('添加',[
    ['新建课程表',()=>tableEditor(),'grid'],['新建课程',()=>courseEditor(),'book'],
    ...(active?[['复制当前课程表',()=>copyTableEditor(active),'layers'],['添加节次',()=>periodEditor(active),'clock'],['添加课程安排',()=>trySlot(active),'add']]:[]),
    ...photoImportActions(),['导入课程表文件',()=>importSchedule(active?.id),'folder']
  ]))];
};
function tableEditor(t) {
  modal(t?'编辑课程表':'新建课程表',()=>formGroup('课程表',[
    textField('name','课程表名称',t?.name,true),dayField('start','开始日期',t?.start||M.today()),dayField('end','结束日期',t?.end||M.shift(M.today(),120)),
    select('parity','第 1 周',[['odd','单周'],['even','双周']],t?.parity||'odd'),checkbox('current','设为当前课程表',t?.current??!data.tables.length)
  ]),v=>{
    const name=requireText(v.name);
    if(!M.validDate(v.start)||!M.validDate(v.end)||v.start>v.end||M.dayNumber(v.end)-M.dayNumber(v.start)>1100)throw Error('请选择有效的日期范围，最多三年');
    if(data.tables.some(x=>x.id!==t?.id&&x.name===name))throw Error('已有同名课程表');
    if(t&&M.related(data,'overrides','table',t.id).some(x=>x.date<v.start||x.date>v.end))throw Error('请先移除超出新日期范围的日期调整');
    let item;
    update(next=>{
      if(v.current)next.tables.forEach(row=>{row.current=false;});
      item=M.remember(next,'tables',{...(t?{id:t.id}:{}),name,start:v.start,end:v.end,parity:v.parity,current:!!v.current});
    },{schedule:true});
    if(!t){close();go('table',{id:item.id});message('已创建课程表');}else done();
  });
}
function courseEditor(c,onSave) {
  const iconOptions=c&&!iconsForCourse.some(([id])=>id===c.icon)?[[c.icon,'原有图标'],...iconsForCourse]:iconsForCourse;
  modal(c?'编辑课程':'新建课程',()=>formGroup('课程',[
    textField('name','课程名称',c?.name,true),('<div class="course-icon-control"><span class="course-icon-preview">'+svg(c?.icon||'book.closed')+'</span>'+select('icon','图标',iconOptions,c?.icon||'book.closed')+'</div>'),select('subject','关联科目',options('subjects','不关联'),c?.subject)
  ])+(c?section('',row('删除课程',{icon:'trash',danger:true,click:()=>confirmDelete('删除课程','课程安排会保留，名称将显示为“未关联课程”。',()=>{erase('courses',c.id,{schedule:true});rerender();})})):''),v=>{
    const name=requireText(v.name);
    if(data.courses.some(x=>x.id!==c?.id&&x.name===name))throw Error('已有同名课程');
    const item=saveRow('courses',{...(c?{id:c.id}:{}),name,icon:v.icon,subject:v.subject},{schedule:true});
    if(onSave){close();onSave(item);}else done();
  },'保存',form=>{
    const picker=form.elements.icon, preview=form.querySelector('.course-icon-preview');
    picker.addEventListener('change',()=>{preview.innerHTML=svg(picker.value,'icon-enter');});
  });
}
function copyTableEditor(t) {
  modal('复制课程表',()=>formGroup('',[textField('name','新课程表名称',t.name+' 副本',true)]),v=>{
    const name=requireText(v.name);
    if(data.tables.some(x=>x.name===name))throw Error('已有同名课程表');
    const newTable=update(next=>M.copyTable(next,t,name),{schedule:true});
    close();go('table',{id:newTable.id});message('已复制课程表');
  });
}
function activeTable(id){update(next=>next.tables.forEach(t=>{t.current=t.id===id;}),{schedule:true});done('已设为当前课程表');}
function manageDelete({title,desc,key,id,table,goBack=false}) {
  const removedSlots=new Set(key==='periods'?slotsFor(table.id).filter(s=>s.period===id).map(s=>s.id):key==='slots'?[id]:[]);
  const affects=k=>{
    const [tableId,occurrence]=k.split('|');
    return tableId===table.id&&(key==='tables'||removedSlots.has(occurrence?.split('@')[0]));
  };
  const affectedKeys=[...new Set([...Object.keys(data.calendarExport||{}),...calendarInFlight])].filter(affects);
  const finish=keep=>{
    update(next=>{
      if(keep)next.calendarExport=Object.fromEntries(Object.entries(next.calendarExport||{}).filter(([k])=>!affects(k)));
      M.remove(next,key,id);
    });
    if(keep)affectedKeys.forEach(key=>calendarForgotten.add(key));
    refreshNative();
    close();if(goBack)back();else rerender();message('已删除');
  };
  if(affectedKeys.length) modal(title,()=>'<p class="info">'+esc(desc)+'</p>'+group(row('同时删除日历事件',{danger:true,click:()=>finish(false)})+row('只删除应用数据',{danger:true,click:()=>finish(true)})));
  else confirmDelete(title,desc,()=>finish(false));
}
pages.table=({id})=>{
  const t=resolve('tables',id);if(!t)return ['课程表',empty('grid','课程表已删除')];
  const periods=periodsFor(id),slots=slotsFor(id),changes=M.related(data,'overrides','table',id).sort((a,b)=>a.date.localeCompare(b.date));
  const actions=[
    ['编辑课程表',()=>tableEditor(t),'pencil'],['添加节次',()=>periodEditor(t),'clock'],['添加课程安排',()=>trySlot(t),'add'],
    ['添加日期调整',()=>overrideEditor(t),'calendar'],['复制一天安排',()=>copyDay(t),'layers'],['复制课程表',()=>copyTableEditor(t),'layers'],
    ...photoImportActions(),['导入课程表文件',()=>importSchedule(id),'folder'],['导出课程表',()=>exportSchedule(t),'share'],
    ['导出到系统日历',()=>manualCalendar(t),'calendar'],
    ['删除课程表',()=>manageDelete({title:'删除课程表',desc:'节次、课程安排和日期调整会一起删除。',key:'tables',id,table:t,goBack:true}),'trash',true]
  ];
  const body=section('课程表',row(t.name,{icon:'grid',detail:tableRange(t),value:t.current?'当前':'',click:()=>tableEditor(t)})+
    (!t.current?row('设为当前课程表',{click:()=>activeTable(id)}):''))+
    section('节次',row('添加节次',{icon:'add',click:()=>periodEditor(t)})+
      periods.map(p=>row(p.name,{icon:'clock',value:clockRange(p.start,p.end),click:()=>periodEditor(t,p)})).join(''))+
    section('课程安排',row('添加课程安排',{icon:'add',click:()=>trySlot(t)})+
      slots.map(s=>{
        const period=resolve('periods',s.period);
        const detail=[M.days[s.weekday-1],period?.name,repeatLabels[s.repeat],s.location,s.teacher].filter(Boolean).join(' · ');
        return row(courseName(s.course),{icon:resolve('courses',s.course)?.icon||'book',detail,
          value:period?clockRange(period.start,period.end):'',click:()=>slotEditor(t,s)});
      }).join(''))+
    section('指定日期调整',row('添加日期调整',{icon:'add',click:()=>overrideEditor(t)})+
      changes.map(o=>row(adjustLabels[o.action]+(o.course?' · '+courseName(o.course):''),{icon:'calendar',detail:zhDate(o.date),value:o.start==null?'':clockRange(o.start,o.end),click:()=>overrideEditor(t,o)})).join(''));
  return [t.name,body,tool('tune','课程表操作',()=>choose('课程表操作',actions))];
};
function requireTimes(v){
  const start=M.minute(v.start),end=M.minute(v.end);
  if(start<0||end<0||start>=end)throw Error('结束时间必须晚于开始时间');
  return [start,end];
}
function periodEditor(t,p,onSave) {
  const order=p?.order??(Math.max(0,...periodsFor(t.id).map(x=>x.order))+1);
  modal(p?'编辑节次':'添加节次',()=>formGroup('节次',[
    textField('name','名称',p?.name||'第 '+order+' 节',true),number('order','顺序',order,1,1000,true,1),
    timeField('start','开始时间',M.hm(p?.start??480)),timeField('end','结束时间',M.hm(p?.end??525))
  ])+(p?section('',row('删除节次',{danger:true,icon:'trash',click:()=>manageDelete({title:'删除节次',desc:'使用该节次的课程安排也会删除。',key:'periods',id:p.id,table:t})})):''),v=>{
    const [start,end]=requireTimes(v);
    const name=requireText(v.name);
    if(periodsFor(t.id).some(r=>r.id!==p?.id&&r.order===Number(v.order)))throw Error('该节次顺序已存在');
    saveRow('periods',{...(p?{id:p.id}:{}),table:t.id,name,start,end,order:Number(v.order)},{schedule:true});
    if(onSave){close();onSave();}else done();
  });
}
function trySlot(t) {
  if(!data.courses.length){choose('请先新建课程',[['新建课程',()=>courseEditor(null,()=>trySlot(t)),'book']]);return;}
  if(!periodsFor(t.id).length){choose('请先添加节次',[['添加节次',()=>periodEditor(t,null,()=>trySlot(t)),'clock']]);return;}
  slotEditor(t);
}
function slotEditor(t,s) {
  const choices=[['','请选择课程'],...options('courses')];
  modal(s?'编辑课程安排':'添加课程安排',()=>formGroup('课程安排',[
    select('course','课程',choices,s?.course??data.courses[0]?.id,true),
    select('weekday','星期',dayOptions,s?.weekday??M.weekday(state.day)),
    select('period','节次',periodsFor(t.id).map(p=>[p.id,p.name+' '+clockRange(p.start,p.end)]),s?.period??periodsFor(t.id)[0]?.id,true),
    select('repeat','重复',Object.entries(repeatLabels),s?.repeat||'weekly')
  ])+formGroup('详情',[textField('teacher','教师',s?.teacher),textField('location','地点',s?.location)])+
    formGroup('提醒',[
      checkbox('reminder','上课与下课提醒',s?.reminder),select('lead','上课提前提醒',[[0,'准时'],[1,'1 分钟'],[3,'3 分钟'],[5,'5 分钟'],[10,'10 分钟'],[15,'15 分钟'],[30,'30 分钟']],s?.lead??5)
    ])+formGroup('系统日历',[checkbox('export','导出课程',s?.export),'<p class="info">启用后，课程名称、时间、地点和教师将写入系统日历。日历账号可能同步这些信息。</p>'])+
    (s?section('',row('删除课程安排',{danger:true,icon:'trash',click:()=>manageDelete({title:'删除课程安排',desc:'这条课程安排和关联日期调整会一起删除。',key:'slots',id:s.id,table:t})})):''),v=>{
    const weekday=Number(v.weekday);
    if(!resolve('courses',v.course)||!periodsFor(t.id).find(p=>p.id===v.period))throw Error('请选择课程和节次');
    if(slotsFor(t.id).some(x=>x.id!==s?.id&&x.weekday===weekday&&x.period===v.period&&(x.repeat===v.repeat||x.repeat==='weekly'||v.repeat==='weekly')))throw Error('该星期与节次已存在相同周次的安排');
    const changed=s&&(s.weekday!==weekday||s.repeat!==v.repeat);
    if(changed&&M.related(data,'overrides','slot',s.id).some(x=>M.weekday(x.date)!==weekday||(v.repeat!=='weekly'&&M.parity(t,x.date)!==v.repeat)))throw Error('请先移除与新星期或周次冲突的日期调整');
    saveRow('slots',{...(s?{id:s.id}:{}),table:t.id,course:v.course,period:v.period,weekday,repeat:v.repeat,teacher:v.teacher.trim(),location:v.location.trim(),reminder:!!v.reminder,lead:Number(v.lead),export:!!v.export},{schedule:true});
    if(v.reminder&&window.DreamerAndroid)DreamerAndroid.requestNotifications();
    if(v.export&&window.DreamerAndroid)DreamerAndroid.requestCalendar();
    done();
  });
}
function overrideEditor(t,o) {
  const date=o?.date||(M.today()>=t.start&&M.today()<=t.end?M.today():t.start);
  modal(o?'编辑日期调整':'添加日期调整',()=>formGroup('指定日期调整',[
    field('date','日期',{type:'date',value:date,min:t.start,max:t.end,required:true}),
    select('action','类型',Object.entries(adjustLabels),o?.action||(slotsFor(t.id).length?'cancel':'add')),
    '<div data-for="slot">'+select('slot','课程安排',[['','请选择课程安排']],o?.slot)+'</div>',
    '<div data-for="course">'+select('course','课程',options('courses','保留原课程'),o?.course)+'</div>',
    '<div data-for="times">'+checkbox('adjustTime','修改上课时间',o?.start!=null)+
    '<div data-for="clock">'+timeField('start','开始时间',M.hm(o?.start??480))+timeField('end','结束时间',M.hm(o?.end??525))+'</div></div>'
  ])+(o?section('',row('删除日期调整',{danger:true,icon:'trash',click:()=>confirmDelete('删除日期调整','确定删除这条日期调整？',()=>{erase('overrides',o.id,{schedule:true});rerender();})})):''),v=>{
    if(!M.validDate(v.date)||v.date<t.start||v.date>t.end)throw Error('日期需在课程表有效范围内');
    if(v.action!=='add'&&!v.slot)throw Error('请选择课程安排');
    if(v.action==='add'&&!resolve('courses',v.course))throw Error('请选择课程');
    if(v.action!=='add'&&M.related(data,'overrides','table',t.id).some(x=>x.id!==o?.id&&x.date===v.date&&x.slot===v.slot))throw Error('这条安排在该日已有调整');
    const [start,end]=v.action==='add'||(v.action==='replace'&&v.adjustTime)?requireTimes(v):[null,null];
    saveRow('overrides',{...(o?{id:o.id}:{}),table:t.id,date:v.date,action:v.action,slot:v.action==='add'?'':v.slot,course:v.action==='cancel'?'':v.course,start,end},{schedule:true}); done();
  },'保存',form=>{
    const display=(key,visible)=>{const element=form.querySelector('[data-for="'+key+'"]');element.hidden=!visible;};
    const sync=(initial=false)=>{
      const kind=form.elements.action.value, day=form.elements.date.value;
      const choices=M.validDate(day)?slotsFor(t.id).filter(s=>s.weekday===M.weekday(day)&&(s.repeat==='weekly'||s.repeat===M.parity(t,day))):[];
      const selected=initial?o?.slot:form.elements.slot.value;
      form.elements.slot.innerHTML='<option value="">请选择课程安排</option>'+choices.map(s=>'<option value="'+esc(s.id)+'">'+esc(courseName(s.course)+' · '+resolve('periods',s.period)?.name)+'</option>').join('');
      form.elements.slot.value=choices.some(s=>s.id===selected)?selected:'';
      display('slot',kind!=='add');display('course',kind!=='cancel');display('times',kind!=='cancel');
      display('clock',kind==='add'||form.elements.adjustTime.checked);
      form.elements.adjustTime.closest('label').hidden=kind==='add';
    };
    form.elements.action.onchange=()=>sync();form.elements.date.onchange=()=>sync();form.elements.adjustTime.onchange=()=>sync();
    sync(true);
  });
}
function copyDay(t) {
  modal('复制一天安排',()=>formGroup('星期',[
    select('source','来源',dayOptions,1),select('target','目标',dayOptions,2),checkbox('replace','替换目标星期的安排',false)
  ]),v=>{
    const source=Number(v.source),target=Number(v.target);
    if(source===target)throw Error('来源和目标星期必须不同');
    const rows=slotsFor(t.id).filter(s=>s.weekday===source);
    if(!rows.length)throw Error('来源星期没有课程安排');
    update(next=>{
      let targets=M.related(next,'slots','table',t.id).filter(s=>s.weekday===target);
      if(v.replace){targets.forEach(s=>M.remove(next,'slots',s.id));targets=[];}
      const written=rows.filter(s=>!targets.some(x=>x.period===s.period&&(x.repeat===s.repeat||x.repeat==='weekly'||s.repeat==='weekly')));
      if(!written.length)throw Error('目标节次已有安排，勾选“替换”可覆盖');
      written.forEach(s=>M.remember(next,'slots',{...s,id:M.id(),weekday:target,export:false}));
    },{schedule:true});
    done('已复制课程安排');
  },'复制');
}
function exportSchedule(t) {
  const json=JSON.stringify(M.exportTimetable(data,t),null,2);
  if(window.DreamerAndroid) DreamerAndroid.saveDocument(t.name+'.json',json);
  else { const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));a.download=t.name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000); }
}
let importReference='';
function importSchedule(id) {
  importReference=id||'';
  if(window.DreamerAndroid){DreamerAndroid.openDocument(importReference);return;}
  const input=document.createElement('input');input.type='file';input.accept='.json,.yaml,.yml,.cses';
  input.onchange=async()=>{const f=input.files[0];if(f)readSchedule(f.name,await f.text());};input.click();
}
function readSchedule(name,raw,referenceId=importReference) {
  try{
    if(raw.length>2e6)throw Error('课程表文件过大');
    const content=raw.replace(/^\uFEFF/,'');
    let parsed;try{parsed=JSON.parse(content);}catch(e){parsed=jsyaml.load(content,{schema:jsyaml.JSON_SCHEMA,maxAliases:100,maxDepth:32});}
    const reference=resolve('tables',referenceId);
    const archive=M.externalArchive(parsed,name,reference);
    const imported=M.importTimetable(data,archive);
    save(imported.data,true);go('table',{id:imported.table.id});message('已导入“'+imported.table.name+'”');
  }catch(e){message('导入失败：'+e.message);}
}
window.androidDocument=readSchedule;
function manualCalendar(t) {
  const slots=slotsFor(t.id);
  if(!slots.length){message('请先添加课程安排');return;}
  if(!window.DreamerAndroid){message('请在 Android 应用中使用系统日历');return;}
  confirmDelete('导出到系统日历','导出后，课程名称、时间、地点和教师将写入系统日历。日历账号可能同步这些信息。',()=>{
    update(next=>M.related(next,'slots','table',t.id).forEach(s=>{s.export=true;}),{schedule:true});DreamerAndroid.requestCalendar();
  },'导出');
}
function calendarPlan() {
  const rows=[];
  for(const t of data.tables.filter(t=>slotsFor(t.id).some(s=>s.export))){
    const index=M.lessonIndex(data,t);
    for(const day of M.datesBetween(t.start,t.end)) for(const item of M.lessons(data,t,day,index)){
      if(item.export)rows.push({
        key:t.id+'|'+item.slot+'@'+day+'|'+item.id,title:item.name,start:M.at(day,item.start),end:M.at(day,item.end),location:item.location,teacher:item.teacher
      });
    }
  }
  return rows;
}
let syncingCalendar=false,syncAgain=false,calendarInFlight=[];
const calendarForgotten=new Set();
function refreshNative() {
  if(!window.DreamerAndroid||loadError)return;
  const table=M.active(data,M.today(),false);
  DreamerAndroid.setReminders(JSON.stringify(M.upcoming(data,table,new Date())));
  if(syncingCalendar){syncAgain=true;return;}
  const rows=calendarPlan(), prior=data.calendarExport||{};
  if(!rows.length&&!Object.keys(prior).length){calendarForgotten.clear();return;}
  syncingCalendar=true;
  calendarInFlight=rows.map(row=>row.key);
  DreamerAndroid.syncCalendar(JSON.stringify(rows),JSON.stringify(prior));
}
window.androidCalendarResult=(raw,error)=>{
  syncingCalendar=false;calendarInFlight=[];
  if(raw&&!loadError) {
    try{const result=JSON.parse(raw), prior=data.calendarExport||{};
      for(const key of calendarForgotten)delete result[key];
      if(JSON.stringify(result)!==JSON.stringify(prior))update(next=>{next.calendarExport=result;});
    }catch(e){message('日历同步记录保存失败：'+e.message);}
  }
  calendarForgotten.clear();
  if(error)message(error);
  if(syncAgain){syncAgain=false;refreshNative();}
};
window.androidScheduleRefresh=refreshNative;
