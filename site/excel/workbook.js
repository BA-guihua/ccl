// Edit only the necessary Open XML parts so the workbook keeps the template layout.
(() => {
  const S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const XR = "http://schemas.microsoft.com/office/spreadsheetml/2009/9/main";
  const EXCEL = "urn:schemas-microsoft-com:office:excel";
  const VML = "urn:schemas-microsoft-com:vml";
  const armor = {Light:["红","FFFF0000"],Heavy:["黄","FFFFC000"],Special:["蓝","FF0070C0"],Elastic:["紫","FF7030A0"]};
  const nicknames = {
    Hovercraft:"气垫船", HoverCraft:"气垫船", KAITEN:"寿司", "KAITEN FX Mk.0":"寿司", Kurokage:"黑影",
    MyoukiKurokage:"黑影", "Myouki Kurokage":"黑影", "Shiro&Kuro":"黑白", ShiroKuro:"黑白",
    Hieronymus:"主教", Perorodzilla:"鸡", Drumbarka:"油桶蟹", "Nightmare Train":"噩梦急行",
    Goz:"格兹", Yesod:"耶索德", Gebura:"格武拉", Geburah:"格武拉", Binah:"蛇",
    HOD:"霍德", Hod:"霍德", Gregorius:"格里高利", Chesed:"切赛德",
  };
  const rankColors = ["FF000000","FFFF00F0","FFFF0000","FFFF6F00","FF184E32"];
  const stage = ["一档","Lunatic","前1000名","前100名"];
  const labels = ["一档使用率","Lunatic使用率","前1000使用率","前100名使用率"];
  const red = "FFFF0000";
  const descend = (root, name, ns = "*") => [...root.getElementsByTagNameNS(ns,name)];
  const child = (root, name) => [...root.children].find(node => node.localName === name);
  const column = n => String.fromCharCode(64 + n);
  const address = (c, r) => column(c) + r;

  function append(parent, name, attrs = {}, value, ns = S) {
    const node = parent.ownerDocument.createElementNS(ns, name);
    for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
    if (value != null) node.textContent = value;
    return parent.appendChild(node);
  }

  function getCell(row, index) {
    const ref = address(index, row.getAttribute("r"));
    const later = [...row.children].find(cell => cell.getAttribute("r") >= ref);
    if (later?.getAttribute("r") === ref) return later;
    const cell = row.ownerDocument.createElementNS(S, "c");
    cell.setAttribute("r", ref);
    row.insertBefore(cell, later || null);
    return cell;
  }

  function value(cell, val) {
    cell.removeAttribute("t");
    for (const node of [...cell.children]) if (["f","v","is"].includes(node.localName)) node.remove();
    if (typeof val === "string") {
      cell.setAttribute("t", "inlineStr");
      const t = append(append(cell,"is"),"t",{},val);
      t.setAttributeNS("http://www.w3.org/XML/1998/namespace","xml:space","preserve");
    } else if (val != null) {
      cell.setAttribute("t", "n");
      append(cell,"v",{},val);
    }
  }

  function rich(cell, title, armors) {
    const colors = Object.keys(armor).filter(key => armors.includes(key));
    if (!colors.length) return value(cell, title);
    value(cell, null);
    cell.setAttribute("t", "inlineStr");
    const inline = append(cell, "is");
    for (const key of colors) {
      const run = append(inline, "r");
      append(append(run,"rPr"),"color",{rgb:armor[key][1]});
      append(run,"t",{},"▍");
    }
    append(append(inline,"r"),"t",{},title);
  }

  function rowClone(exemplar, number) {
    const row = exemplar.cloneNode(true);
    row.setAttribute("r", number);
    for (const cell of row.children) cell.setAttribute("r",cell.getAttribute("r").replace(/\d+$/, number));
    return row;
  }

  function season(battle, showArmor=false) {
    const raw = battle.boss.split(": ").at(-1);
    const boss = nicknames[raw] || raw;
    const place = (battle.terrain || "").replace("市街","街区").replace("室外","野外");
    const noPlace = place.includes("/") || ["油桶蟹","噩梦急行","黑影","气垫船","耶索德","格武拉","格里高利"].includes(boss);
    return battle.season + (showArmor ? armor[battle.armor]?.[0] || "" : "") + (noPlace ? "" : place) + boss;
  }

  function extent(sheet, last) {
    child(sheet,"dimension").setAttribute("ref", "A1:Y" + last);
    for (const node of descend(child(sheet,"sheetViews"),"selection")) {
      for (const attr of ["activeCell","sqref"]) if (node.hasAttribute(attr)) node.setAttribute(attr,"A1");
    }
  }

  function rankStyler(styles) {
    const fonts = child(styles,"fonts"), formats = child(styles,"cellXfs");
    const cache = new Map();
    return (cell, rank) => {
      const rgb = rankColors[rank] || rankColors[0];
      const style = Number(cell.getAttribute("s") || 0);
      const key = style + ":" + rgb;
      if (!cache.has(key)) {
        const format = formats.children[style].cloneNode(true);
        const font = fonts.children[Number(format.getAttribute("fontId") || 0)].cloneNode(true);
        let color = child(font,"color");
        if (!color) color = append(font,"color");
        for (const attr of [...color.attributes]) color.removeAttribute(attr.name);
        color.setAttribute("rgb",rgb);
        format.setAttribute("fontId",fonts.children.length);
        format.setAttribute("applyFont","1");
        cache.set(key, formats.children.length);
        fonts.append(font);
        formats.append(format);
        fonts.setAttribute("count",fonts.children.length);
        formats.setAttribute("count",formats.children.length);
      }
      cell.setAttribute("s",cache.get(key));
    };
  }

  function populateStudent(student, rows, start, notes, colorRank) {
    const set = (r,c,v) => value(getCell(rows[r],c),v);
    const rate = p => p == null ? null : Number((p / 100).toFixed(10));
    const overCapacity = new Set();
    set(1,1,student.type);
    set(1,5,student.name);
    set(8,1,student.release ? student.release.replaceAll("-","/") + "实装" : null);
    set(9,1,student.role);
    for (let row=10; row<21; row++) {
      for (let col=1; col<=5; col++) set(row,col,null);
    }
    set(21,1,null);
    student.raid_rows.slice(0,11).forEach((record,i) => {
      record.checks.forEach((hits,b) => set(i+10,b+1,hits.length ? "✔" : null));
      rich(getCell(rows[i+10],5),season(record.battle),record.checks.flat());
    });
    const overflow = student.raid_rows.slice(11);
    if (overflow.length) {
      set(21,1,"在本格的批注内查看另外" + overflow.length + "个就业...");
      const text = overflow.map(record => {
        const marks = record.checks.flatMap((hits,i) => {
          if (!hits.length) return [];
          const types = hits.map(hit => armor[hit]?.[0]).filter(Boolean).join("/");
          return [stage[i] + (types ? "（" + types + "）" : "")];
        });
        return season(record.battle) + "  " + marks.join(" / ");
      }).join("\n");
      notes.push([start+21,text]);
    }
    student.panels.forEach((panel,b) => {
      const left = 6 + b*5, right = left+4;
      const [count, avg, peak, own] = panel.metrics;
      set(3,right,count);
      set(7,left,rate(avg));
      set(9,left,rate(peak));
      set(11,left,rate(own));
      if (avg > 100) overCapacity.add(address(left,start+7));
      if (peak > 100) overCapacity.add(address(left,start+9));
      [[5,left],[6,right],[8,right],[10,right]].forEach(([row,col],i) => {
        const result = panel.ranks[i];
        const cell = getCell(rows[row],col);
        value(cell, result ? "#" + result.join("/") : null);
        if (result) colorRank(cell,result[0]);
      });
      set(9,right,panel.best ? season(panel.best.battle,true) : null);
      set(11,right,panel.own ? season(panel.own.battle,true) : null);
      for (let i=0; i<3; i++) {
        const detail = panel.details[i], row = 13+i*3;
        const values = detail ? [
          [season(detail.battle,true),labels[b],rate(detail.total_pct),"自出占比",rate(detail.own_share_pct)],
          ["未开专","S1","S2","S3","S4"],
          detail.build.map(rate),
        ] : Array.from({length:3}, () => Array(5).fill(null));
        if (detail?.total_pct > 100) overCapacity.add(address(left+2,start+row));
        values.forEach((fields,j) => fields.forEach((field,k) => set(row+j,left+k,field)));
      }
    });
    return overCapacity;
  }

  const shiftRefs = (refs, shift) => refs.replace(/\d+/g, row => Number(row)+shift);
  function redBar(sheet, before, ref, priority) {
    const condition = append(sheet,"conditionalFormatting",{sqref:ref});
    const rule = append(condition,"cfRule",{type:"dataBar",priority});
    const bar = append(rule,"dataBar",{showValue:1,minLength:10,maxLength:90});
    append(bar,"cfvo",{type:"num",val:0});
    append(bar,"cfvo",{type:"num",val:1});
    append(bar,"color",{rgb:red});
    sheet.insertBefore(condition,before);
  }

  function fillMain(sheet, students, notes, colorRank) {
    const rows = child(sheet,"sheetData"), merges = child(sheet,"mergeCells");
    const validations = child(sheet,"dataValidations");
    const extended = descend(sheet,"conditionalFormattings",XR)[0];
    const extensionById = new Map([...extended.children].map(ext => [child(ext,"cfRule").getAttribute("id"),ext]));
    const conditions = [...sheet.children].filter(node => node.localName === "conditionalFormatting");
    const baseRows = [...rows.children], baseMerges = [...merges.children], baseValidations = [...validations.children];
    for (const collection of [rows, merges, validations, extended]) collection.replaceChildren();
    for (const condition of conditions) condition.remove();
    let priority = 1;
    const rowBatch = sheet.ownerDocument.createDocumentFragment();
    const rulesBatch = sheet.ownerDocument.createDocumentFragment();
    students.forEach((student,i) => {
      const shift = i*25, first = shift+1;
      const group = baseRows.map((base,j) => rowClone(base,first+j));
      const redCells = populateStudent(student,group,first,notes,colorRank);
      rowBatch.append(...group);
      for (const merge of baseMerges) append(merges,"mergeCell",{ref:shiftRefs(merge.getAttribute("ref"),shift)});
      for (const base of baseValidations) {
        const rule = base.cloneNode(true);
        rule.setAttribute("sqref",shiftRefs(base.getAttribute("sqref"),shift));
        validations.append(rule);
      }
      for (const base of conditions) {
        const condition = base.cloneNode(true);
        const ref = shiftRefs(condition.getAttribute("sqref"),shift);
        condition.setAttribute("sqref",ref);
        const isRed = redCells.delete(ref);
        for (const rule of condition.children) rule.setAttribute("priority",priority++);
        if (isRed) descend(condition,"color",S)[0].setAttribute("rgb",red);
        for (const id of descend(condition,"id",XR)) {
          const ext = extensionById.get(id.textContent)?.cloneNode(true);
          if (!ext) continue;
          const nextId = "{" + crypto.randomUUID().toUpperCase() + "}";
          id.textContent = nextId;
          const rule = child(ext,"cfRule"), bar = child(rule,"dataBar");
          rule.setAttribute("id",nextId);
          child(ext,"sqref").textContent = ref;
          if (isRed) {
            const fill = bar.ownerDocument.createElementNS(XR,"x14:fillColor");
            fill.setAttribute("rgb",red);
            bar.insertBefore(fill,child(bar,"negativeFillColor") || child(bar,"axisColor") || null);
          }
          extended.append(ext);
        }
        rulesBatch.append(condition);
      }
      for (const ref of redCells) redBar(sheet,validations,ref,priority++);
    });
    rows.append(rowBatch);
    sheet.insertBefore(rulesBatch,validations);
    merges.setAttribute("count",merges.children.length);
    validations.setAttribute("count",validations.children.length);
    extent(sheet,students.length*25);
  }

  function fillRanking(sheet, book, students) {
    const rows = child(sheet,"sheetData");
    const base = rows.children[10];
    for (const row of [...rows.children].slice(10)) row.remove();
    students.forEach((student,i) => {
      const row = rowClone(base,i+11);
      const values = [i+1,student.name,student.type === "活动赠送" ? "赠送" : student.type];
      values.push(...student.panels.flatMap(panel => panel.ranks.map(rank => rank?.[0])));
      values.forEach((field,index) => value(getCell(row,index+1),field));
      rows.append(row);
    });
    const last = students.length+10;
    const filter = child(sheet,"autoFilter");
    filter.setAttribute("ref","A10:S"+last);
    filter.replaceChildren();
    for (const name of descend(book,"definedName",S)) {
      if (name.getAttribute("localSheetId") !== "1") continue;
      const key = name.getAttribute("name");
      if (key === "_xlnm.Print_Area") name.textContent = "排名!$A$1:$S$"+last;
      if (key === "_xlnm._FilterDatabase") name.textContent = "排名!$A$10:$S$"+last;
    }
    extent(sheet,last);
  }

  function addNotes(comments, vml, notes) {
    const authors = child(comments,"authors"), list = child(comments,"commentList");
    authors.replaceChildren();
    list.replaceChildren();
    append(authors,"author",{},"就业统计生成器");
    notes.forEach(([row,message],i) => {
      const note = append(list,"comment",{ref:"A"+row,authorId:0});
      append(append(note,"text"),"t",{},message);
      const shape = append(vml,"v:shape",{id:"_x0000_s"+(1025+i),type:"#_x0000_t202",fillcolor:"#ffffe1",
        style:"position:absolute;width:310pt;height:225pt;visibility:hidden"},null,VML);
      const client = append(shape,"x:ClientData",{ObjectType:"Note"},null,EXCEL);
      append(client,"x:Anchor",{},"2, 10, "+(row-1)+", 2, 13, 10, "+(row+11)+", 10",EXCEL);
      append(client,"x:Row",{},row-1,EXCEL);
      append(client,"x:Column",{},0,EXCEL);
    });
  }

  async function addPortraits(zip, drawing, rels, students, spriteUrl) {
    const base = drawing.firstElementChild;
    const original = rels.firstElementChild;
    drawing.replaceChildren();
    rels.replaceChildren();
    if (!students.some(student => student.avatar != null)) return;
    const sprite = new Image();
    sprite.src = spriteUrl;
    await sprite.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d");
    for (const [i,student] of students.entries()) {
      if (student.avatar == null) continue;
      const k = student.avatar, x = k%20*96, y = Math.floor(k/20)*96;
      if (x+96 > sprite.naturalWidth || y+96 > sprite.naturalHeight) continue;
      ctx.clearRect(0,0,96,96);
      ctx.drawImage(sprite,x,y,96,96,0,0,96,96);
      const filename = "student_"+student.id+".png", rid = "rIdAvatar"+student.id;
      zip.file("xl/media/"+filename,canvas.toDataURL("image/png").split(",")[1],{base64:true});
      const rel = original.cloneNode();
      rel.setAttribute("Id",rid);
      rel.setAttribute("Target","../media/"+filename);
      rels.append(rel);
      const anchor = base.cloneNode(true);
      for (const marker of ["from","to"]) child(child(anchor,marker),"row").textContent = 25*i+2;
      const meta = descend(anchor,"cNvPr")[0];
      meta.setAttribute("id",i+1);
      meta.setAttribute("name",student.name);
      descend(anchor,"blip")[0].setAttributeNS(R,"r:embed",rid);
      drawing.append(anchor);
    }
  }

  async function workbook(template, students, spriteUrl) {
    const zip = await JSZip.loadAsync(template);
    const paths = ["xl/worksheets/sheet1.xml","xl/worksheets/sheet2.xml","xl/styles.xml","xl/workbook.xml",
      "xl/comments1.xml","xl/drawings/vmlDrawing1.vml","xl/drawings/drawing1.xml","xl/drawings/_rels/drawing1.xml.rels"];
    const parser = new DOMParser(), serializer = new XMLSerializer();
    const docs = await Promise.all(paths.map(async path => {
      const tree = parser.parseFromString(await zip.file(path).async("string"),"application/xml");
      if (tree.querySelector("parsererror")) throw Error("Excel 模板损坏：" + path);
      return tree;
    }));
    const [main,rank,styles,book,comments,vml,draw,rels] = docs.map(doc => doc.documentElement);
    const notes = [];
    fillMain(main,students,notes,rankStyler(styles));
    fillRanking(rank,book,students);
    addNotes(comments,vml,notes);
    await addPortraits(zip,draw,rels,students,spriteUrl);
    for (let i=0; i<paths.length; i++) zip.file(paths[i],serializer.serializeToString(docs[i]));
    return zip.generateAsync({type:"blob",compression:"DEFLATE",
      mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }

  window.BAEmployment.workbook = workbook;
})();
