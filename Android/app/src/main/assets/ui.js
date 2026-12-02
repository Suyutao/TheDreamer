'use strict';
const M=window.Dreamer;
const app=document.querySelector('#app');
const sheet=document.querySelector('#sheet');
let data, loadError='';
try { data=M.load(window.DreamerAndroid ? DreamerAndroid.readData() : localStorage.getItem('data')); }
catch(e) { data=M.fresh(); loadError=e.message; }
const tabs=[['today','今天','sun'],['analysis','分析','trend'],['database','数据库','database'],['schedule','课程表','grid']];
const state={tab:'today',page:'today',args:{},stack:[],day:M.today(),intro:data.onboarded||loadError?-1:0,range:30,analysisSubject:'',query:'',filter:'',selection:null,trendIds:null,trendRange:'',from:'',to:''};
let callbacks=new Map(), modalCallbacks=new Map(), drawingModal=false, sequence=0, noticeTimer;
const icons={
  camera:'<path d="M4 6h4l2-2h4l2 2h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m3 16 4-4 4 4 5-5 5 5"/>',
  sun:'<path d="M2 17h20M5 20h14M7 17a5 5 0 0 1 10 0M12 3v3M4 8l2 2m12 0 2-2M2 13h2m16 0h2"/>',
  trend:'<path d="M3 3v18h18M6 15l5-5 4 3 6-8m-4 0h4v4"/>',
  database:'<ellipse cx="12" cy="5.5" rx="8" ry="3.3"/><path d="M4 5.5v13c0 4.4 16 4.4 16 0v-13M4 12c0 4.4 16 4.4 16 0"/>',
  grid:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M9 4v16m6-16v16"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="m10 2-.7 3-2 .8L4.7 4.5 2.6 8l2.2 2.1v2.5L2.6 15l2.1 3.5 2.7-1 2 .9.6 3.6h4l.7-3.6 2-.9 2.6 1 2-3.5-2.2-2.4v-2.5L21.4 8l-2.1-3.5-2.6 1.3-2-.8L14 2z"/>',
  add:'<path d="M12 5v14M5 12h14"/>',back:'<path d="m14.5 5-7 7 7 7"/>',next:'<path d="m9 5 7 7-7 7"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01"/>',
  book:'<path d="M12 5v16M3 4c5-2 7 0 9 1 2-1 4-3 9-1v15c-5-2-7 0-9 2-2-2-4-4-9-2z"/>',
  cap:'<path d="m2 9 10-5 10 5-10 5-10-5zm4 3v5c4 3 8 3 12 0v-5m4-3v7"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M7 3v4m10-4v4m-9 8 3 3 5-5"/>',
  layers:'<path d="m3 7 9-4 9 4-9 4-9-4zm0 5 9 4 9-4m-18 5 9 4 9-4"/>',
  tune:'<path d="M3 6h18M3 12h18M3 18h18"/><circle fill="var(--card)" cx="8" cy="6" r="2"/><circle fill="var(--card)" cx="16" cy="12" r="2"/><circle fill="var(--card)" cx="10" cy="18" r="2"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  bar:'<path d="M3 3v18h19M7 17v-5m5 5V7m5 10V9m4 8V3"/>',
  pie:'<path d="M11 3a9 9 0 1 0 10 10H11zM15 2v7h7a8 8 0 0 0-7-7z"/>',
  scatter:'<path d="M3 3v18h18M7 16h.01M9 11h.01M12 14h.01M15 8h.01M19 5h.01M18 11h.01" stroke-width="2.2"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  pencil:'<path d="m4 16-1 5 5-1L20 8l-4-4L4 16zm10-10 4 4"/>',
  person:'<circle cx="12" cy="7" r="3"/><path d="M5 21v-2c0-4 14-4 14 0v2"/>',
  pin:'<path d="m9 3 6 0-1 6 3 4H7l3-4zM12 13v8"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 4v3"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  bell:'<path d="M6 10a6 6 0 0 1 12 0v4l2 3H4l2-3zm4 10a2 2 0 0 0 4 0"/>',
  location:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  folder:'<path d="M3 5h7l2 3h9v12H3z"/>',
  share:'<path d="M8 7l4-4 4 4m-4-4v12M7 10H4v11h16V10h-3"/>',
  trash:'<path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  math:'<path d="M8 5c-3 0-3 4-3 7s0 7-3 7m1-9h6m3 1 7 8m0-8-7 8m9-9 1-2m-1-1h1"/>',
  chemistry:'<path d="M9 3h6m-5 0v8l-6 9h16l-6-9V3M8 15h8"/>',
  atom:'<ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/><path d="M12 12h.01"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  doc:'<path d="M5 3h10l4 4v14H5zM8 10h8m-8 4h8m-8 4h6"/>'
};
const symbolMap={'book.closed':'book','graduationcap':'cap','graduationcap.fill':'cap','function':'math','flask':'chemistry','atom':'atom','globe':'globe','pencil':'pencil','text.book.closed':'book','book':'book','laptopcomputer':'grid','music.note':'doc','sportscourt':'cap','building.columns':'layers','leaf':'chemistry','sum':'math','character.book.closed':'book','desktopcomputer':'grid'};
const nameIcons={'语文':'doc','数学':'math','英语':'globe','物理':'atom','化学':'chemistry','生物':'chemistry','地理':'globe','信息技术':'grid','历史':'layers'};
const svg=(name,cls='')=>'<svg viewBox="0 0 24 24" aria-hidden="true"'+(cls?' class="'+cls+'"':'')+'>'+(icons[symbolMap[name]||name]||icons.book)+'</svg>';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const num=n=>Number.isFinite(Number(n))?Number(Number(n).toFixed(2)).toLocaleString('zh-CN',{useGrouping:false}):'—';
const zhDate=v=>{const s=String(v).slice(0,10);return M.validDate(s)?s.slice(0,4)+'年'+Number(s.slice(5,7))+'月'+Number(s.slice(8,10))+'日':'—';};
const subject=id=>M.get(data,'subjects',id);
const rowIcon=s=>nameIcons[s?.name]||'book';
const resolve=(key,id)=>M.get(data,key,id);
function action(callback) {
  const key=String(++sequence);
  (drawingModal?modalCallbacks:callbacks).set(key,callback);
  return ' data-action="'+key+'"';
}
const tool=(icon,label,fn)=>'<button type="button" class="icon-btn" aria-label="'+esc(label)+'" title="'+esc(label)+'"'+action(fn)+'>'+svg(icon)+'</button>';
const primary=(label,fn,secondary=false)=>'<button type="button" class="'+(secondary?'secondary':'primary')+'"'+action(fn)+'>'+esc(label)+'</button>';
function row(label,{detail='',value='',icon='',click,badge=false,danger=false,chevron=true}={}) {
  const tag=click?'button':'div';
  return '<'+tag+(click?' type="button"'+action(click):'')+' class="row'+(danger?' danger':'')+'">'+(icon?svg(icon):'')+'<span class="grow"><span class="label">'+esc(label)+'</span>'+(detail?'<small class="detail">'+esc(detail)+'</small>':'')+'</span>'+(value!==''?'<span class="value'+(badge?' badge':'')+'">'+esc(value)+'</span>':'')+(click&&chevron?svg('next','chev'):'')+'</'+tag+'>';
}
const group=body=>'<div class="group">'+body+'</div>';
const section=(title,body,boxed=true)=>'<section>'+(title?'<h2>'+esc(title)+'</h2>':'')+(boxed?group(body):body)+'</section>';
const empty=(icon,title,desc='',cta='')=>'<div class="empty">'+svg(icon)+'<h3>'+esc(title)+'</h3>'+(desc?'<p>'+esc(desc)+'</p>':'')+cta+'</div>';
function segments(labels,current,fn,sliding=false) {
  return '<div class="segments'+(sliding?' segments-sliding':'')+'">'+labels.map(([value,label])=>{
    const selected=current===value;
    return '<button type="button" aria-pressed="'+selected+'" class="'+(selected?'sel':'')+'"'+action(()=>fn(value))+'>'+
      (sliding&&selected?'<span class="segment-highlight" aria-hidden="true"></span>':'')+esc(label)+'</button>';
  }).join('')+'</div>';
}
const formGroup=(title,fields)=>section(title,fields.join(''));
function field(name,label,{type='text',value='',options,required=false,min,max,step,placeholder='',maxlength=180}={}) {
  let input;
  const attrs=' name="'+esc(name)+'"'+(required?' required':'');
  if(type==='select') input='<select'+attrs+'>'+options.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(v)===String(value)?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select>';
  else if(type==='textarea') input='<textarea'+attrs+' maxlength="'+maxlength+'" rows="3">'+esc(value)+'</textarea>';
  else input='<input'+attrs+' type="'+type+'"'+(type==='checkbox'?(value?' checked':''):' value="'+esc(value)+'"')+(min!=null?' min="'+esc(min)+'"':'')+(max!=null?' max="'+esc(max)+'"':'')+(step!=null?' step="'+esc(step)+'"':'')+(type==='text'?' maxlength="'+maxlength+'"':'')+(placeholder?' placeholder="'+esc(placeholder)+'"':'')+'>';
  return '<label class="field"><span>'+esc(label)+'</span>'+input+'</label>';
}
const select=(name,label,options,value,required=false)=>field(name,label,{type:'select',options,value,required});
const textField=(name,label,value,required=false)=>field(name,label,{value,required});
const number=(name,label,value,min=0,max=1000,required=false,step='any')=>field(name,label,{type:'number',value,min,max,required,step});
const checkbox=(name,label,value)=>field(name,label,{type:'checkbox',value});
const dayField=(name,label,value)=>field(name,label,{type:'date',value,required:true});
const timeField=(name,label,value)=>field(name,label,{type:'time',value,required:true});
const options=(key,emptyLabel)=>[...(emptyLabel==null?[]:[['',emptyLabel]]),...data[key].map(r=>[r.id,r.name])];
function modal(title,body,submit,label='保存',configure) {
  modalCallbacks.clear();
  drawingModal=true;
  try {
    sheet.innerHTML='<div class="sheet-head"><h2>'+esc(title)+'</h2>'+tool('close','关闭',close)+'</div><div class="sheet-body">'+(submit?'<form>':'')+body()+(submit?'<p class="error" role="alert"></p><div class="actions">'+primary('取消',close,true)+'<button class="primary" type="submit">'+esc(label)+'</button></div></form>':'')+'</div>';
  } finally { drawingModal=false; }
  if(!sheet.open) sheet.showModal();
  sheet.scrollTop=0;
  if(submit) {
    const form=sheet.querySelector('form');
    form.addEventListener('submit', e=>{
      e.preventDefault();
      const values=Object.fromEntries(new FormData(form));
      const error=form.querySelector('.error');
      error.textContent='';
      try { submit(values,form); }
      catch(e) { error.textContent=e.message; error.scrollIntoView({block:'nearest'}); }
    });
    configure?.(form);
  }
}
function close(){ if(sheet.open) sheet.close(); }
function message(txt) {
  const node=document.querySelector('#notice');
  node.textContent=txt; node.classList.add('show');
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>node.classList.remove('show'),3200);
}
function choose(title, entries) {
  modal(title,()=>group(entries.map(([label,fn,icon,danger])=>row(label,{icon,danger,click:()=>{close();fn();}})).join('')));
}
function confirmDelete(title, description, fn, caption='删除') {
  modal(title,()=>'<p class="info">'+esc(description)+'</p>',()=>{fn();close();},caption);
}
function save(next, schedule=false) {
  if(loadError) throw Error(loadError+'。请先在调试设置中重置数据。');
  const raw=JSON.stringify(next);
  if(window.DreamerAndroid) {
    const error=DreamerAndroid.writeData(raw);
    if(error) throw Error(error);
  } else localStorage.setItem('data',raw);
  data=next;
  if(schedule) refreshNative();
}
function update(fn,{schedule=false}={}) { const next=M.clone(data); const result=fn(next); save(next,schedule); return result; }
function saveRow(key,values,{schedule=false}={}) {
  return update(next=>M.remember(next,key,values),{schedule});
}
function requireText(value,msg='请输入名称') { const s=String(value??'').trim(); if(!s) throw Error(msg); return s; }
function erase(key,id,{schedule=false}={}) { update(next=>M.remove(next,key,id),{schedule}); }
function go(page,args={}) {
  close();
  state.stack.push({page:state.page,args:state.args,scroll:app.querySelector('main')?.scrollTop||0});
  state.page=page;state.args=args; render();
}
function back() {
  if(sheet.open){ close();return true; }
  if(state.intro>=0) { if(state.intro>0){state.intro--;render();return true;} return false; }
  const item=state.stack.pop();
  if(item){state.page=item.page;state.args=item.args;render(item.scroll);return true;}
  if(state.tab!=='today'){tab('today');return true;}
  return false;
}
function tab(key) {
  const previous=state.tab;
  close();state.tab=state.page=key;state.args={};state.stack=[];render(0,previous!==key?previous:null);
}
function rerender(){render(app.querySelector('main')?.scrollTop||0);}
function done(note='已保存') { close(); rerender(); message(note); }
function openLink(url) {
  if(window.DreamerAndroid) DreamerAndroid.openLink(url);
  else window.open(url,'_blank','noopener,noreferrer');
}
function render(scroll=0,previousTab=null) {
  callbacks.clear();
  if(state.intro>=0){renderIntro();return;}
  const [title,body,tools='',subtitle='']=pages[state.page](state.args);
  const showTabs=state.stack.length===0;
  const nav='<nav class="tabs" aria-label="主标签">'+tabs.map(([key,label,icon])=>'<button type="button" class="'+(key===state.tab?'sel':'')+'"'+(key===state.tab?' aria-current="page"':'')+action(()=>tab(key))+'>'+svg(icon)+'<span>'+label+'</span></button>').join('')+'</nav>';
  app.innerHTML='<div class="shell"><header><div class="toolbar"><div>'+(showTabs?(state.page==='database'?tool('gear','设置',()=>go('settings')):''):tool('back','返回',back))+'</div><div>'+tools+'</div></div><h1>'+esc(title)+'</h1>'+(subtitle?'<p class="sub">'+esc(subtitle)+'</p>':'')+'</header><main class="'+(showTabs?'with-tabs':'')+'"><div class="wrap">'+body+'</div></main>'+(showTabs?nav:'')+'</div>';
  app.querySelector('main').scrollTop=scroll;
  if(previousTab&&showTabs&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const buttons=[...app.querySelectorAll('.tabs button')];
    const previous=buttons[tabs.findIndex(([key])=>key===previousTab)];
    const current=app.querySelector('.tabs .sel');
    const indicator=document.createElement('i');
    indicator.className='tab-indicator';
    indicator.setAttribute('aria-hidden','true');
    const nav=current.parentElement, from=previous.offsetLeft, to=current.offsetLeft;
    indicator.style.cssText='left:'+to+'px;top:'+current.offsetTop+'px;width:'+current.offsetWidth+'px;height:'+current.offsetHeight+'px;--travel:'+(from-to)+'px';
    nav.prepend(indicator);
    current.classList.add('shifting');
    indicator.addEventListener('animationend',()=>{
      indicator.remove();current.classList.remove('shifting');
    },{once:true});
  }
  if(state.page==='schedule') wireSwipe();
  if(state.page==='all') bindSearch(v=>{state.query=v;});
}
function firstSetup(samples=false,subjects=false) {
  const first=!data.onboarded;
  update(next=>{
    next.onboarded=true;
    if((samples||subjects)&&!next.subjects.length) {
      const list=[['语文',150],['数学',150],['英语',150],['物理',100],['化学',100],['生物',100]];
      list.forEach(([name,total],idx)=>{
        const s=M.remember(next,'subjects',{name,total,description:'',pinned:idx<3,order:idx});
        if(samples) for(let j=0;j<6;j++)
          M.remember(next,'exams',{name:'示例考试 '+(j+1),date:M.shift(M.today(),-41+j*7)+'T09:00',score:Math.floor(total*(.67+j*.034+(((idx*5+j*3)%7)-3)/90)),total,subject:s.id,group:'',classRank:null,gradeRank:null,questions:[]});
      });
      if(samples) {
        const math=next.subjects[1], c=M.remember(next,'collections',{name:'数学周练',subject:math.id,total:30});
        M.remember(next,'practices',{name:'数学周练',subject:math.id,collection:c.id,date:M.today()+'T10:00',score:22,total:30});
      }
    }
  });
  state.intro=-1; if(first) tab('today');else render();
}
function renderIntro() {
  const index=state.intro;
  const stages=[
    '<img src="icon.png" alt=""><h1>欢迎使用 The Dreamer</h1><p>由学生打造，为学生服务\n通过数据分析实现学习的自由、秩序与自我掌控</p>',
    svg('trend')+'<h1>核心功能</h1>'+group(row('多维数据分析',{detail:'查看成绩趋势与科目表现',icon:'trend'})+row('科目管理',{detail:'组织考试、练习和考试组',icon:'book'})+row('课程表',{detail:'查看课程安排与课前提醒',icon:'calendar'})),
    svg('lock')+'<h1>隐私与权限</h1><p>The Dreamer 重视您的隐私</p>'+group(row('数据存储在设备上',{icon:'database'})+row('按需启用课程提醒和系统日历',{icon:'bell'})),
    svg('cap')+'<h1>开始您的学习之旅</h1><p>选择一种方式开始使用 The Dreamer</p>'+group(row('添加示例数据',{icon:'bar',click:()=>firstSetup(true)})+row('添加默认科目',{icon:'book',click:()=>firstSetup(false,true)})+row('空白开始',{icon:'add',click:()=>firstSetup()}))
  ];
  app.innerHTML='<div class="onboarding"><div class="actions">'+primary('跳过',()=>firstSetup(),true)+'</div><div class="copy">'+stages[index]+'</div><footer><div class="dots">'+stages.map((_,i)=>'<i class="'+(i===index?'sel':'')+'"></i>').join('')+'</div><div class="actions">'+(index?primary('上一页',()=>{state.intro--;render();},true):'')+(index<3?primary('下一页',()=>{state.intro++;render();}):'')+'</div></footer></div>';
}
const pages={};
document.body.addEventListener('click',e=>{
  const target=e.target.closest('[data-action]');
  if(!target) return;
  const fn=(sheet.contains(target)?modalCallbacks:callbacks).get(target.dataset.action);
  if(fn)try{fn(e);}catch(error){message(error.message);}
});
window.androidBack=back;
