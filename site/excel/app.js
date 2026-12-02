const $ = (id) => document.getElementById(id);
const brackets = [
  ["1-20000名","一档 · 前 20,000 名"], ["Lunatic难度","Lunatic"],
  ["1-1000名","前 1,000 名"], ["1-100名","前 100 名"],
];
const choices = {};
let model, snapshot, picking, editingRule = null, exporting = false;
const keyOf = (rule) => [rule.student,rule.battle,rule.bracket].join("|");
const storageKey = "ba-employment-rules-v1";
let rules;
try { rules=JSON.parse(localStorage.getItem(storageKey)); } catch { rules=null; }
function saveRules() {
  try { localStorage.setItem(storageKey, JSON.stringify(rules)); } catch {}
}
const element = (tag, cls, text) => {
  const e=document.createElement(tag);
  if (cls) e.className=cls;
  if (text!=null) e.textContent=text;
  return e;
};
const studentBy = (id) => model.students.find((s)=>s.id===Number(id));
const battleBy = (id) => model.battles.find((b)=>b.id===id);
function avatar(student) {
  const icon=element("span","avatar",student.avatar==null?student.name[0]:null);
  if (student.avatar!=null) {
    icon.style.backgroundImage=`url('${new URL("../avatars/sprite.webp", location.href).href}')`;
    icon.style.backgroundSize="680px 510px";
    icon.style.backgroundPosition=`${-(student.avatar%20)*34}px ${-Math.floor(student.avatar/20)*34}px`;
  }
  icon.setAttribute("aria-hidden","true");
  return icon;
}
function studentContents(target,student,detail) {
  const text=element("span","student-text");
  text.append(element("b",null,student.name));
  if (detail) text.append(element("small",null,detail));
  target.append(avatar(student),text);
}
function message(text,failed=false) {
  $("feedback").textContent=text;
  $("feedback").classList.toggle("error",failed);
}
function updateSelection() {
  for (const button of document.querySelectorAll("[data-pick]")) {
    const student=choices[button.dataset.pick];
    button.replaceChildren();
    if (student) studentContents(button,student,student.release||"实装日期未核实");
    else button.textContent="搜索学生";
    button.disabled=!model;
  }
  const first=model?.students.indexOf(choices.first)??-1;
  const last=model?.students.indexOf(choices.last)??-1;
  const count=first>=0&&last>=first ? last-first+1 : 0;
  $("selection-count").textContent=`${count} 名学生`;
  $("roster-panel").hidden=!count;
  $("roster").replaceChildren();
  if (count) {
    for (const student of model.students.slice(first,last+1)) {
      const chip=element("span","chip");
      studentContents(chip,student);
      $("roster").append(chip);
    }
  }
  $("export").disabled=!count||exporting||Boolean(model?.missing.length);
  if (first>=0&&last>=0&&first>last) message("首位学生的实装顺序须早于或等于末位。",true);
}
function populatePicker() {
  const q=$("search").value.trim().toLocaleLowerCase();
  const found=model.students.filter((s)=>`${s.name} ${s.en} ${s.id}`.toLocaleLowerCase().includes(q));
  $("results").replaceChildren();
  if (!found.length) $("results").append(element("p",null,"没有符合条件的学生"));
  for (const student of found) {
    const button=element("button","result");
    studentContents(button,student,`${student.release||"实装日期未核实"} · ${student.id}`);
    button.addEventListener("click",()=>{
      choices[picking]=student;
      $("picker").close();
      message("");
      updateSelection();
    });
    $("results").append(button);
  }
}
for (const button of document.querySelectorAll("[data-pick]")) button.addEventListener("click",()=>{
  if (!model) return;
  picking=button.dataset.pick;
  $("picker-title").textContent={first:"选择首位学生",last:"选择末位学生",rule:"选择规则适用学生"}[picking];
  $("search").value="";
  populatePicker();
  $("picker").showModal();
  $("search").focus();
});
$("close-picker").addEventListener("click",()=>$("picker").close());
$("search").addEventListener("input",populatePicker);
function renderBrackets() {
  const battle=battleBy($("season").value);
  const before=$("bracket").value;
  $("bracket").replaceChildren();
  for (const [value,label] of brackets) {
    if (!battle?.brackets.includes(value)) continue;
    $("bracket").add(new Option(label,value));
  }
  if ([...$("bracket").options].some(o=>o.value===before)) $("bracket").value=before;
}
$("season").addEventListener("change",renderBrackets);
function renderRules() {
  $("rule-list").replaceChildren();
  $("rules-count").textContent=`${rules.length} 条规则`;
  for (const rule of rules) {
    const student=studentBy(rule.student), battle=battleBy(rule.battle);
    if (!student||!battle) continue;
    const row=element("div","rule-row");
    const action=["打勾","计次","计入平均"].filter((_,i)=>[rule.mark,rule.count,rule.average][i]!==false);
    studentContents(row,student,`${battle.label} · ${rule.bracket} · ${action.join("、")}`);
    const edit=element("button","edit-rule","编辑");
    edit.type="button";
    edit.setAttribute("aria-label",`编辑 ${student.name} ${battle.label}`);
    edit.onclick=()=>editRule(rule);
    const remove=element("button",null,"移除");
    remove.type="button";
    remove.setAttribute("aria-label",`移除 ${student.name} ${battle.label}`);
    remove.onclick=()=>{
      if (editingRule===keyOf(rule)) endEdit();
      rules=rules.filter((r)=>keyOf(r)!==keyOf(rule)); saveRules(); renderRules();
    };
    row.append(edit,remove);
    $("rule-list").append(row);
  }
}
function editRule(rule) {
  editingRule=keyOf(rule);
  choices.rule=studentBy(rule.student);
  $("season").value=rule.battle;
  renderBrackets();
  $("bracket").value=rule.bracket;
  $("rule-mark").checked=rule.mark!==false;
  $("rule-count").checked=rule.count!==false;
  $("rule-average").checked=rule.average!==false;
  $("rule-error").textContent="";
  $("save-rule").textContent="保存修改";
  $("cancel-rule").hidden=false;
  updateSelection();
  $("rule-form").scrollIntoView({block:"nearest"});
  $("rule-mark").focus({preventScroll:true});
}
function endEdit() {
  editingRule=null;
  $("save-rule").textContent="添加规则";
  $("cancel-rule").hidden=true;
  $("rule-error").textContent="";
  for (const id of ["rule-mark","rule-count","rule-average"]) $(id).checked=true;
}
$("cancel-rule").addEventListener("click",endEdit);
$("rule-form").addEventListener("submit",(e)=>{
  e.preventDefault();
  if (!choices.rule) { $("rule-error").textContent="请先选择学生。"; return; }
  const rule={student:choices.rule.id,battle:$("season").value,bracket:$("bracket").value,
    mark:$("rule-mark").checked,count:$("rule-count").checked,average:$("rule-average").checked};
  if (!rule.mark&&!rule.count&&!rule.average) { $("rule-error").textContent="请至少勾选一项处理方式。"; return; }
  $("rule-error").textContent="";
  if (editingRule && editingRule!==keyOf(rule) && rules.some((r)=>keyOf(r)===keyOf(rule))) {
    $("rule-error").textContent="这个学生在该场次和分段已有一条规则。";
    return;
  }
  rules=rules.filter((r)=>keyOf(r)!==keyOf(rule)&&keyOf(r)!==editingRule);
  rules.push(rule);
  saveRules();
  endEdit();
  renderRules();
});
async function read(url) {
  const response=await fetch(url,{cache:"no-store"});
  if (!response.ok) throw Error(`读取 ${url} 失败（HTTP ${response.status}）`);
  return response;
}
async function readSnapshot() {
  const source=await (await read("../data.js")).text();
  return JSON.parse(source.slice(source.indexOf("=")+1).trim().replace(/;$/, ""));
}
async function load() {
  $("reload").disabled=true;
  try {
    const [next, data]=await Promise.all([read("../snapshot/catalog.json").then(r=>r.json()),readSnapshot()]);
    if (["generatedAt","latestDate","raidCount","blockCount"].some(key=>next.snapshot[key]!==data.meta[key])) {
      throw Error("站点正在发布新版数据，请稍后重新读取。");
    }
    snapshot=data;
    model=next;
    message("");
    for (const k of Object.keys(choices)) choices[k]=studentBy(choices[k]?.id);
    $("synced").textContent=model.synced||"暂无同步记录";
    $("snapshot").textContent=model.snapshotTime||"—";
    $("coverage").textContent=`共 ${model.snapshot.raidCount} 期 · 始于 ${formatDate(model.oldest)}`;
    for (const [kind,id] of [["TA","ta"],["GA","ga"]]) {
      const b=model.latest[kind];
      $(id).textContent=`${b.season} · ${b.boss}`;
      $(id+"-date").textContent=formatDate(b.date);
    }
    $("coverage-warning").hidden=!model.missing.length&&!model.syncError;
    $("coverage-warning").textContent=model.missing.length
      ?`快照缺少已结算场次：${model.missing.join("、")}`
      :model.syncError ? `更新待重试，当前可继续使用上次的快照。${model.syncError}`:"";
    const undated = model.students.filter(s=>!s.release);
    $("release-warning").hidden=!undated.length;
    $("release-warning").textContent=undated.length
      ?`${undated.length} 名学生的实装日待核实，暂按图鉴顺序定位。 ${undated.map(s=>s.name).join("、")}`:"";
    const select=$("season"), before=select.value;
    select.replaceChildren();
    for (const b of model.battles) select.add(new Option(b.label,b.id));
    if (battleBy(before)) select.value=before;
    renderBrackets();
    if (!Array.isArray(rules)) rules=model.rules;
    renderRules();
    updateSelection();
  } catch (error) {
    model=null;
    message(`读取失败：${error.message}`,true);
    updateSelection();
  } finally { $("reload").disabled=false; }
}
function formatDate(date) {
  const s=String(date);
  return `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6)}`;
}
$("reload").addEventListener("click",load);
$("export").addEventListener("click",async()=>{
  if (exporting) return;
  exporting=true;
  updateSelection();
  message("正在读取赛季数据并生成 Excel…");
  try {
    const first=choices.first, last=choices.last;
    const students=await BAEmployment.calculate(model,snapshot,first.id,last.id,rules,
      year=>read(`../snapshot/full/${year}.json`).then(r=>r.json()));
    const template=await (await read("template.xlsx")).arrayBuffer();
    const url=URL.createObjectURL(await BAEmployment.workbook(template,students,"../avatars/sprite.webp"));
    const link=element("a");
    link.href=url;
    link.download=`就业统计_${first.name}至${last.name}.xlsx`;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
    message("已生成 Excel。");
  } catch(error) { message(`导出失败：${error.message}`,true); }
  finally { exporting=false; updateSelection(); }
});
updateSelection();
load();
