'use strict';
const chartNames={line:'折线图',bar:'柱状图',pie:'占比图',scatter:'散点图',heat:'热力图'};
const palette=['#007aff','#ff9500','#30a46c','#b25ae3','#ff5278','#23a3b7','#c99910'];
const examName=e=>e.name||'考试';
const subjectName=id=>subject(id)?.name||'未知科目';
const formatScore=e=>num(e.score)+' / '+num(e.total);
function bindSearch(fn) {
  const input=app.querySelector('input[type=search]');
  if(!input) return;
  input.oninput=event=>{
    if(event.isComposing || input.value===state.query) return;
    const position=input.selectionStart;
    fn(input.value);
    rerender();
    const newInput=app.querySelector('input[type=search]');
    newInput.focus({preventScroll:true});
    if(position!==null) newInput.setSelectionRange(position,position);
  };
}
function recordRow(e,kind='exams') {
  return row(e.name||'练习',{detail:subjectName(e.subject)+' · '+zhDate(e.date),value:formatScore(e),icon:kind==='exams'?'doc':'pencil',click:()=>go('record',{kind,id:e.id})});
}
const groupedExam=(id)=>M.records(data,'exams','group',id);
const subjectsSorted=()=>data.subjects.slice().sort((a,b)=>a.order-b.order||a.name.localeCompare(b.name,'zh'));
const addMenu=(subject='')=>choose('添加数据',[
  ['添加考试',()=>recordEditor('exams',null,subject),'doc'],
  ['添加练习',()=>recordEditor('practices',null,subject),'pencil'],
  ['添加科目',()=>subjectEditor(),'book'],
  ['添加考试组',()=>groupEditor(),'layers']
]);
pages.database=()=>{
  const subjects=subjectsSorted();
  const listed=subjects.length?subjects.map(s=>row(s.name,{detail:'满分 '+num(s.total)+' 分',value:M.related(data,'exams','subject',s.id).length||'',badge:true,icon:rowIcon(s),click:()=>go('subject',{id:s.id})})).join(''):
    empty('book','暂无科目','点击右上角 + 添加数据',primary('添加科目',()=>subjectEditor()));
  const charts=row('所有数据',{icon:'list',detail:'查看所有考试和练习记录',value:data.exams.length||'',badge:true,click:()=>{state.query='';state.filter='';state.selection=null;go('all');}})+
    row('趋势分析',{icon:'trend',detail:'查看分数趋势与科目表现',click:()=>{state.trendIds=null;state.trendRange='';go('trend');}})+
    Object.entries(chartNames).map(([key,name])=>row(name,{icon:key==='line'?'trend':key,detail:'查看'+name+'分析',click:()=>go('chart',{type:key})})).join('');
  return ['数据库',section('科目',listed)+section('图表',charts),tool('add','添加数据',()=>addMenu())];
};
pages.subjects=()=>{
  const items=subjectsSorted().map((s,i)=>row(s.name,{detail:'满分 '+num(s.total)+' 分',value:s.pinned?'置顶':'',icon:rowIcon(s),click:()=>choose(s.name,[
    ['查看数据',()=>go('subject',{id:s.id}),'book'],['编辑',()=>subjectEditor(s),'pencil'],
    ...(i>0?[['上移',()=>orderSubject(s,i-1),'pin']]:[]),
    ...(i<subjectsSorted().length-1?[['下移',()=>orderSubject(s,i+1),'list']]:[]),
    ['删除科目',()=>deleteSubject(s),'trash',true]
  ])})).join('');
  return ['管理科目',section('全部科目',items||empty('book','暂无科目','',primary('添加科目',()=>subjectEditor()))),tool('add','添加科目',()=>subjectEditor())];
};
function orderSubject(s,index) {
  const order=subjectsSorted().map(r=>r.id);
  order.splice(order.indexOf(s.id),1);order.splice(index,0,s.id);
  update(next=>order.forEach((id,i)=>{M.get(next,'subjects',id).order=i;})); rerender();
}
function subjectEditor(s) {
  modal(s?'编辑科目':'添加科目',()=>formGroup('基本信息',[
    textField('name','科目名称',s?.name,true),number('total','满分 (1–1000)',s?.total??100,1,1000,true),
    field('description','科目描述',{value:s?.description,type:'textarea',maxlength:1000})
  ])+formGroup('选项',[checkbox('pinned','在摘要中置顶',s?.pinned)]),v=>{
    const name=requireText(v.name);
    if(data.subjects.some(x=>x.id!==s?.id&&x.name===name)) throw Error('这个科目名称已存在');
    saveRow('subjects',{...(s?{id:s.id}:{}),name,total:Number(v.total),description:v.description.trim(),pinned:!!v.pinned,order:s?.order??(Math.max(-1,...data.subjects.map(x=>x.order))+1)});
    done();
  });
}
function deleteSubject(s) {
  confirmDelete('删除科目','“'+s.name+'”的考试、练习和模板也会删除。',()=>{
    erase('subjects',s.id);if(state.page==='subject') {close();back();} else rerender();message('已删除科目');
  });
}
pages.subject=({id,period='30'})=>{
  const s=subject(id); if(!s)return ['科目',empty('book','科目已删除')];
  const exams=M.records(data,'exams','subject',id), collections=M.related(data,'collections','subject',id);
  const e=exams[0];
  const stats=M.stats(exams);
  const filtered=period===''?exams:exams.filter(x=>x.date>=M.shift(M.today(),-Number(period)));
  const body=section('',segments([['30','月'],['180','6个月'],['365','年'],['','全部']],period,value=>{state.args={id,period:value};rerender();}),false)+
    section('',chart('line',filtered,{percent:false})+(filtered.length?row('最新成绩',{value:formatScore(filtered[0])}):''))+
    section(s.name,(s.description?'<p class="info">'+esc(s.description)+'</p>':'')+row('平均',{value:exams.length?num(stats.average):'—'})+row('最高',{value:e?num(Math.max(...exams.map(x=>x.score)))+' / '+num(s.total):'—'})+row('考试次数',{value:String(exams.length)}))+
    section('选项',row('在摘要中置顶',{icon:'pin',value:s.pinned?'已置顶':'',click:()=>{saveRow('subjects',{id,pinned:!s.pinned});rerender();}})+row('显示所有数据',{click:()=>{state.query='';state.filter=id;state.selection=null;go('all',{subject:id});}})+row('编辑科目',{click:()=>subjectEditor(s)})+row('试卷模板',{icon:'doc',click:()=>go('templates',{subject:id})}))+
    section('练习类别',row('新建类别',{icon:'add',click:()=>collectionEditor(null,id)})+collections.map(c=>row(c.name,{value:M.related(data,'practices','collection',c.id).length+' 次',icon:'folder',click:()=>go('collection',{id:c.id})})).join(''))+
    section('最近考试',exams.slice(0,8).map(x=>recordRow(x)).join('')||empty('doc','暂无考试记录'));
  return [s.name,body,tool('add','添加记录',()=>choose('添加记录',[
    ['添加考试',()=>recordEditor('exams',null,id),'doc'],['添加练习',()=>recordEditor('practices',null,id),'pencil'],
    ['添加练习类别',()=>collectionEditor(null,id),'folder'],['删除科目',()=>deleteSubject(s),'trash',true]
  ]))];
};
function collectionEditor(c,subjectId,reopen) {
  if(!data.subjects.length){message('请先添加科目');return;}
  modal(c?'编辑练习类别':'新建练习类别',()=>formGroup('练习类别',[
    textField('name','名称',c?.name,true),select('subject','科目',options('subjects'),c?.subject||subjectId,true),
    number('total','满分',c?.total??100,0.01,10000,true)
  ]),v=>{
    const name=requireText(v.name);
    if(data.collections.some(x=>x.id!==c?.id&&x.subject===v.subject&&x.name===name))throw Error('该科目已有同名类别');
    const item=update(next=>{
      const updated=M.remember(next,'collections',{...(c?{id:c.id}:{}),name,subject:v.subject,total:Number(v.total)});
      if(c && c.subject!==v.subject) for(const p of M.related(next,'practices','collection',c.id)) p.subject=v.subject;
      return updated;
    });
    if(reopen){close();reopen(item);}else done();
  });
}
pages.collection=({id})=>{
  const c=resolve('collections',id);if(!c)return ['练习类别',empty('folder','类别已删除')];
  const practices=M.records(data,'practices','collection',id);
  return [c.name,section('练习信息',row('科目',{value:subjectName(c.subject)})+row('满分',{value:num(c.total)})+row('编辑类别',{icon:'pencil',click:()=>collectionEditor(c)}))+
    section('练习记录',practices.map(p=>recordRow(p,'practices')).join('')||empty('pencil','暂无练习记录'))+
    section('',row('删除类别',{icon:'trash',danger:true,click:()=>confirmDelete('删除类别','类别中的所有练习记录也会删除。',()=>{erase('collections',id);close();back();})})),
    tool('add','添加练习',()=>recordEditor('practices',null,c.subject,c.id))];
};
function optional(value) { return value==null||String(value).trim()===''?null:Number(value); }
function dateTime(value='') {
  const now=new Date();
  return value||M.today()+'T'+M.hm(now.getHours()*60+now.getMinutes());
}
function rankFields(prefix,label,s){
  return '<fieldset><legend>'+label+'</legend>'+number(prefix+'Rank','名次',s?.rank,1,100000,false,1)+number(prefix+'Average','平均分',s?.average,0,10000)+number(prefix+'Median','中位分',s?.median,0,10000)+'</fieldset>';
}
function rank(v,key,total) {
  const result={rank:optional(v[key+'Rank']),average:optional(v[key+'Average']),median:optional(v[key+'Median'])};
  if(Object.values(result).every(x=>x===null))return null;
  if(result.average>total||result.median>total)throw Error('平均分和中位分不能超过满分');
  if(result.rank===null)throw Error('请填写排名名次');
  return result;
}
function groupTitle(g,s){ return g&&s?g.semester+g.name+' - '+s.name:''; }
function recordEditor(kind,e=null,subjectId='',collectionId='') {
  if(!data.subjects.length){choose('请先添加科目',[['添加科目',()=>subjectEditor(),'book']]);return;}
  const practice=kind==='practices';
  if(practice&&(!data.collections.length||(!e&&subjectId&&!data.collections.some(c=>c.subject===subjectId)))){
    choose('请先新建练习类别',[['新建练习类别',()=>collectionEditor(null,subjectId,c=>recordEditor(kind,e,c.subject,c.id)),'folder']]);
    return;
  }
  let selected=e?.subject||subjectId||subjectsSorted()[0]?.id;
  const preset=e?.collection||collectionId||data.collections.find(c=>c.subject===selected)?.id||data.collections[0]?.id;
  const total=e?.total??(practice?resolve('collections',preset)?.total:subject(selected)?.total)??100;
  if(practice&&!data.collections.some(c=>c.subject===selected)) selected=resolve('collections',preset)?.subject||selected;
  const draftQuestions=M.clone(e?.questions||[]);
  const draftTotal=total;
  const templateOptions=()=>[['','不使用模板'],...data.templates.map(t=>[t.id,t.name])];
  modal((e?'编辑':'添加')+(practice?'练习':'考试'),()=>formGroup(practice?'练习信息':'考试信息',[
    ...(!practice?[select('group','考试组',options('groups','单科考试'),e?.group)]:[]),
    textField('name',practice?'练习名称':'考试名称',e?.name,!practice&&!e?.group),
    select('subject','科目',options('subjects'),selected,true),
    ...(practice?[select('collection','所属类别',options('collections','请选择类别'),preset,true)]:[]),
    field('date','时间',{type:'datetime-local',value:dateTime(e?.date),required:true}),
    number('score','成绩',e?.score,0,10000,true),
    number('total','满分',total,0.01,10000,true)
  ])+(!practice?formGroup('排名与题目',[
    rankFields('class','班级排名',e?.classRank),rankFields('grade','年级排名',e?.gradeRank),
    select('template','试卷模板',templateOptions(),e?.template),
    '<div id="questionScores"></div>'
  ]):'')+'<div class="actions"><button type="reset" class="secondary">重置表单</button></div>',(v,form)=>{
    const s=subject(v.subject), col=resolve('collections',v.collection);
    if(!s||(practice&&(!col||col.subject!==s.id))) throw Error('请选择有效的科目和练习类别');
    if(!M.validDate(v.date.slice(0,10))||M.minute(v.date.slice(11))<0) throw Error('请输入有效的日期和时间');
    const score=Number(v.score), max=Number(v.total);
    if(!Number.isFinite(score)||!Number.isFinite(max)||score>max||score<0||max<=0)throw Error('成绩须在 0 和满分之间');
    const q=practice?[]:draftQuestions.map((x,i)=>{
      const value=optional(v['question'+i]);if(value!==null&&(value<0||value>x.points)) throw Error('第 '+x.number+' 题的得分超出分值');
      return {...x,score:value};
    });
    saveRow(kind,{...(e?{id:e.id}:{}),name:requireText(v.name||(practice?col.name:groupTitle(resolve('groups',v.group),s))),subject:s.id,date:v.date,score,total:max,
      ...(practice?{collection:col.id}:{group:v.group,template:v.template,questions:q,classRank:rank(v,'class',max),gradeRank:rank(v,'grade',max)})});
    done();
  },'保存记录',form=>{
    const setOptions=(node,items,selected)=>{node.innerHTML=items.map(([val,label])=>'<option value="'+esc(val)+'">'+esc(label)+'</option>').join('');node.value=items.some(([val])=>val===selected)?selected:items[0]?.[0]||'';};
    const redrawQuestions=()=>{const node=form.querySelector('#questionScores');if(node)node.innerHTML=draftQuestions.map((q,i)=>number('question'+i,'第 '+q.number+' 题 / '+num(q.points),q.score,0,q.points)).join('');};
    const sync=(initial=false,pick)=>{
      const id=form.elements.subject.value;
      if(practice){
        const items=M.related(data,'collections','subject',id).map(c=>[c.id,c.name]);
        setOptions(form.elements.collection,items.length?items:[['','暂无类别']],pick);
        if(!initial)form.elements.total.value=resolve('collections',form.elements.collection.value)?.total||subject(id)?.total||100;
      } else {
        setOptions(form.elements.template,[['','不使用模板'],...data.templates.filter(t=>t.subject===id).map(t=>[t.id,t.name])],initial?e?.template:'');
        if(!initial){form.elements.total.value=subject(id)?.total||100;draftQuestions.length=0;redrawQuestions();}
      }
    };
    let generated='';
    const syncName=()=>{
      if(practice)return;
      const name=form.elements.name, group=resolve('groups',form.elements.group.value);
      const newName=groupTitle(group,subject(form.elements.subject.value));
      name.required=!group;
      if(!name.value||name.value===generated)name.value=newName;
      generated=newName;
    };
    sync(true,preset);syncName();redrawQuestions();
    form.elements.subject.onchange=()=>{sync();syncName();};
    if(!practice)form.elements.group.onchange=syncName;
    if(practice)form.elements.collection.onchange=()=>{form.elements.total.value=resolve('collections',form.elements.collection.value)?.total||100;};
    else form.elements.template.onchange=()=>{
      const t=resolve('templates',form.elements.template.value);
      draftQuestions.splice(0,draftQuestions.length,...M.clone(t?.questions||[]));
      form.elements.total.value=draftQuestions.length?draftQuestions.reduce((a,q)=>a+q.points,0):subject(form.elements.subject.value)?.total||draftTotal;
      redrawQuestions();
    };
    form.addEventListener('reset',()=>setTimeout(()=>{form.elements.subject.value=selected;form.elements.total.value=draftTotal;draftQuestions.splice(0,draftQuestions.length,...M.clone(e?.questions||[])); sync(true,preset);syncName();redrawQuestions();},0));
  });
}
pages.record=({kind,id})=>{
  const e=resolve(kind,id);if(!e)return ['详细信息',empty('doc','记录已删除')];
  const exam=kind==='exams';
  const ranking=(r,title)=>r?section(title,row('名次',{value:'第 '+r.rank+' 名'})+(r.average!==null?row('平均分',{value:num(r.average)}):'')+(r.median!==null?row('中位分',{value:num(r.median)}):'')):'';
  return ['详细信息',section('样本详细信息',row('科目',{value:subjectName(e.subject)})+
    row(exam?'考试名称':'练习名称',{value:e.name})+row('日期',{value:zhDate(e.date)})+row('时间',{value:e.date.slice(11,16)})+
    row('分数',{value:formatScore(e)})+row('得分率',{value:num(M.percent(e))+'%'})+
    (e.group?row('考试组',{value:resolve('groups',e.group)?.name||'',click:()=>go('group',{id:e.group})}):'')+
    (e.collection?row('练习类别',{value:resolve('collections',e.collection)?.name||'',click:()=>go('collection',{id:e.collection})}):''))+
    ranking(e.classRank,'班级排名')+ranking(e.gradeRank,'年级排名')+
    (e.questions?.length?section('题目得分',e.questions.map(q=>row('第 '+q.number+' 题',{detail:[q.type,q.method].filter(Boolean).join(' · '),value:(q.score===null?'—':num(q.score))+' / '+num(q.points)})).join('')):'')+
    section('',row(exam?'编辑考试':'编辑练习',{icon:'pencil',click:()=>recordEditor(kind,e)})+row('删除记录',{icon:'trash',danger:true,click:()=>confirmDelete('删除记录','确定删除“'+e.name+'”？',()=>{erase(kind,id);close();back();message('已删除记录');})})),
    tool('pencil','编辑记录',()=>recordEditor(kind,e))];
};
pages.all=({subject:fixed})=>{
  const all=[...data.exams.map(r=>({...r,kind:'exams'})),...data.practices.map(r=>({...r,kind:'practices'}))].sort((a,b)=>b.date.localeCompare(a.date));
  const q=state.query.trim().toLowerCase();
  const filtered=all.filter(r=>(!state.filter||r.subject===state.filter)&&(!q||[r.name,subjectName(r.subject),r.date,resolve('groups',r.group)?.name||''].some(x=>x.toLowerCase().includes(q))));
  const selected=state.selection;
  const filter=section('',row('科目',{value:subjectName(state.filter)==='未知科目'?'全部':subjectName(state.filter),click:()=>choose('筛选科目',options('subjects','全部').map(([id,name])=>[name,()=>{state.filter=id;rerender();},'book']))}),'boxed');
  const search='<input class="search" type="search" placeholder="搜索考试、练习或科目" aria-label="搜索记录" value="'+esc(state.query)+'">';
  const choices=selected?'<div class="actions">'+primary('全选',()=>{filtered.forEach(r=>selected.add(r.id));rerender();},true)+primary('添加到考试组',()=>batchGroup(filtered.filter(x=>x.kind==='exams'&&selected.has(x.id))),true)+primary('删除 ('+selected.size+')',()=>{
    const items=all.filter(r=>selected.has(r.id));
    if(!items.length){message('请先选择记录');return;}
    confirmDelete('删除记录','确定删除 '+items.length+' 条记录？',()=>{update(next=>items.forEach(r=>M.remove(next,r.kind,r.id)));state.selection=null;rerender();});
  })+'</div>':'';
  const contents=subjectsSorted().map(s=>{
    const items=filtered.filter(e=>e.subject===s.id);
    if(!items.length)return '';
    return section(s.name,items.map(r=>selected?'<label class="row check-row"><input type="checkbox" '+(selected.has(r.id)?'checked ':'')+action(e=>{e.target.checked?selected.add(r.id):selected.delete(r.id);rerender();})+'><span class="grow">'+esc(r.name)+'</span><span class="value">'+esc(formatScore(r))+'</span></label>':recordRow(r,r.kind)).join(''));
  }).join('');
  return ['所有数据',search+(!fixed?filter:'')+choices+(contents||section('',empty('list','暂无记录',q?'没有匹配的搜索结果。':'添加考试或练习记录后会显示在这里。'))),
    tool(selected?'close':'list',selected?'退出批量编辑':'批量编辑',()=>{state.selection=selected?null:new Set();rerender();})+tool('add','添加数据',()=>addMenu(fixed))];
};
function batchGroup(exams) {
  if(!exams.length){message('请先选择考试记录');return;}
  choose('添加到考试组',options('groups','单科考试').map(([id,name])=>[name,()=>{update(next=>exams.forEach(e=>M.remember(next,'exams',{id:e.id,group:id})));state.selection=null;rerender();message('已更新考试组');},'layers']).concat([['添加新考试组',()=>groupEditor(null,exams),'add']]));
}
function groupEditor(g,exams=[]) {
  modal(g?'编辑考试组':'添加考试组',()=>formGroup('考试组信息',[
    textField('name','考试组名称',g?.name,true),textField('semester','学期',g?.semester,true)
  ]),v=>{
    const name=requireText(v.name),semester=requireText(v.semester,'请输入学期');
    update(next=>{
      const group=M.remember(next,'groups',{...(g?{id:g.id}:{}),name,semester});
      for(const e of exams) M.remember(next,'exams',{id:e.id,group:group.id});
    });
    if(exams.length)state.selection=null;
    done();
  });
}
pages.groups=()=>['考试组管理',section('考试组',data.groups.map(g=>{
  const exams=groupedExam(g.id);
  return row(g.name,{detail:g.semester+' · '+exams.length+' 场考试',value:exams.length?num(exams.reduce((a,x)=>a+x.score,0)):'',icon:'layers',click:()=>go('group',{id:g.id})});
}).join('')||empty('layers','暂无考试组','',primary('添加考试组',()=>groupEditor()))),tool('add','添加考试组',()=>groupEditor())];
function groupPick(g) {
  const eligible=M.records(data,'exams').filter(e=>e.group!==g.id);
  if(!eligible.length){message('暂无可添加的考试');return;}
  modal('添加考试',()=>group(eligible.map(e=>'<label class="row check-row"><input type="checkbox" name="exam" value="'+esc(e.id)+'"><span class="grow">'+esc(e.name)+'<small class="detail">'+esc(subjectName(e.subject))+'</small></span><span class="value">'+esc(formatScore(e))+'</span></label>').join('')),(_,form)=>{
    const selected=new FormData(form).getAll('exam');
    if(!selected.length) throw Error('请选择考试');
    update(next=>selected.forEach(id=>M.remember(next,'exams',{id,group:g.id})));done();
  },'添加');
}
pages.group=({id})=>{
  const g=resolve('groups',id);if(!g)return ['考试组',empty('layers','考试组已删除')];
  const exams=groupedExam(id);
  const stats=section('统计信息',row('考试场次',{value:String(exams.length)})+row('总分',{value:num(exams.reduce((a,x)=>a+x.score,0))})+row('平均分',{value:num(M.mean(exams.map(x=>x.score)))}));
  const unlink=e=>choose(e.name,[['查看考试详情',()=>go('record',{kind:'exams',id:e.id}),'doc'],['从考试组移除',()=>{saveRow('exams',{id:e.id,group:''});rerender();},'trash',true]]);
  return [g.name,section('基本信息',row('学期',{value:g.semester})+row('创建时间',{value:zhDate(g.createdAt)}))+stats+
    section('考试列表',row('添加考试',{icon:'add',click:()=>groupPick(g)})+exams.map(e=>row(e.name,{detail:subjectName(e.subject)+' · '+zhDate(e.date),value:formatScore(e),click:()=>unlink(e)})).join(''))+
    section('',row('编辑信息',{icon:'pencil',click:()=>groupEditor(g)})+row('删除考试组',{icon:'trash',danger:true,click:()=>confirmDelete('删除考试组','其中的考试将变为单科考试。',()=>{erase('groups',id);close();back();})})),
    tool('add','添加考试',()=>groupPick(g))];
};
pages.templates=({subject:fixed})=>{
  const items=data.templates.filter(t=>!fixed||t.subject===fixed);
  return ['模板管理',section('试卷模板',items.map(t=>row(t.name,{detail:subjectName(t.subject)+' · '+t.questions.length+' 题',value:num(t.questions.reduce((a,q)=>a+q.points,0))+' 分',icon:'doc',click:()=>templateEditor(t)})).join('')||
    empty('doc','暂无试卷模板','',primary('添加模板',()=>templateEditor(null,fixed)))),tool('add','添加模板',()=>templateEditor(null,fixed))];
};
function templateEditor(t,fixed='') {
  if(!data.subjects.length){message('请先添加科目');return;}
  const questions=M.clone(t?.questions||[{number:'1',points:10,type:'',method:''}]);
  modal(t?'编辑试卷模板':'添加试卷模板',()=>formGroup('模板信息',[
    textField('name','名称',t?.name,true),select('subject','科目',options('subjects'),t?.subject||fixed,true)
  ])+'<div id="templateQuestions"></div><div class="actions">'+primary('添加题目',()=>sheet.querySelector('form').addQuestion(),true)+
    (t?primary('删除模板',()=>confirmDelete('删除模板','已录入的题目得分会保留。',()=>{update(next=>{M.remove(next,'templates',t.id);for(const e of M.related(next,'exams','template',t.id))e.template='';});rerender();}),true):'')+'</div>',(v,form)=>{
    const name=requireText(v.name);
    if(data.templates.some(x=>x.id!==t?.id&&x.subject===v.subject&&x.name===name))throw Error('该科目已有同名模板');
    form.readQuestions();
    if(!questions.length)throw Error('请至少添加一道题');
    const unique=new Set();
    for(const q of questions){q.number=requireText(q.number,'请输入题号');q.points=Number(q.points);if(unique.has(q.number)||!(q.points>0))throw Error('题号须唯一，分值须大于 0');unique.add(q.number);}
    saveRow('templates',{...(t?{id:t.id}:{}),name,subject:v.subject,questions});done();
  },'保存',form=>{
    const node=form.querySelector('#templateQuestions');
    function read(){
      for(let i=0;i<questions.length;i++)for(const key of ['number','points','type','method']) questions[i][key]=form.elements[key+i].value;
    }
    function draw() {
      node.innerHTML=questions.map((q,i)=>'<fieldset><legend>题目 '+(i+1)+'</legend>'+
        textField('number'+i,'题号',q.number,true)+number('points'+i,'分值',q.points,0.01,10000,true)+
        textField('type'+i,'题型',q.type)+textField('method'+i,'考法',q.method)+
        '<button type="button" class="secondary danger" data-remove-question="'+i+'">移除</button></fieldset>').join('');
    }
    form.readQuestions=read;
    form.addQuestion=()=>{if(questions.length>=100){message('最多可添加 100 道题');return;}read();questions.push({number:String(questions.length+1),points:10,type:'',method:''});draw();};
    node.addEventListener('click',e=>{const i=e.target.dataset.removeQuestion;if(i===undefined)return;read();questions.splice(Number(i),1);draw();});
    draw();
  });
}
