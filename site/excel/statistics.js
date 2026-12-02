// The query snapshot supplies default statistics. Full shards are read only for exceptions.
(() => {
  const bracketNames = ["1-20000名", "Lunatic难度", "1-1000名", "1-100名"];
  const battleKey = (battle, bracket) => JSON.stringify([battle, bracket]);

  function compare(a, b) {
    return b.total_pct - a.total_pct || b.battle.date - a.battle.date ||
      a.battle.id.localeCompare(b.battle.id, "en");
  }

  function buildStudent(student, entries, rules) {
    const checks = new Map();
    const panels = bracketNames.map((bracket, index) => {
      const counted = new Set();
      const average = [];
      const appearances = [];
      for (const entry of entries.values()) {
        if (entry.b !== bracket || !entry.d) continue;
        const rule = rules.get(battleKey(entry.battle.id, bracket));
        if (entry.u <= 20 && !rule) continue;
        const {source_db: source, armor} = entry.battle;
        if (rule?.mark !== false) {
          if (!checks.has(source)) checks.set(source, {battle: entry.battle, checks: bracketNames.map(() => new Set())});
          checks.get(source).checks[index].add(armor || "");
        }
        if (rule?.count !== false) counted.add(source);
        if (rule?.average !== false) average.push(entry.u);
        if (rule?.count === false && rule?.average === false) continue;
        appearances.push({battle: entry.battle, total_pct: entry.u, own_pct: entry.o,
          own_share_pct: entry.p, build: entry.s});
      }
      appearances.sort(compare);
      const best = appearances[0];
      const own = appearances.reduce((top, entry) => {
        if (!top) return entry;
        const better = entry.own_pct - top.own_pct || entry.battle.date - top.battle.date ||
          top.battle.id.localeCompare(entry.battle.id, "en");
        return better > 0 ? entry : top;
      }, null);
      const avg = counted.size > 1 && average.length
        ? Number((average.reduce((sum, n) => sum + n, 0) / average.length).toFixed(2)) : null;
      return {metrics: [counted.size || null, avg, best?.total_pct ?? null, own?.own_pct ?? null],
        best, own, details: appearances.slice(0, 3), ranks: Array(4).fill(null)};
    });
    const raid_rows = [...checks.values()].sort((a, b) => a.battle.date - b.battle.date)
      .map(({battle, checks}) => ({battle, checks: checks.map(hits => [...hits].sort())}));
    return {...student, panels, raid_rows};
  }

  async function calculate(model, snapshot, first, last, rules, loadFull) {
    if (model.missing.length) throw Error("已结算场次尚未补齐。");
    const start = model.students.findIndex(student => student.id === first);
    const end = model.students.findIndex(student => student.id === last);
    if (start < 0 || end < start) throw Error("请选择有效的首尾学生。");
    const battleIndex = new Map(model.battles.map(battle => [battle.id, battle]));
    const shards = new Map();
    const students = await Promise.all(model.students.slice(start, end + 1).map(async (student) => {
      const entries = new Map();
      for (const entry of snapshot.stats[student.id] || []) {
        const battle = battleIndex.get(entry.k);
        if (!battle) continue;
        for (const band of entry.br) entries.set(battleKey(entry.k, band.b), {...band, battle});
      }
      const applied = new Map();
      for (const rule of rules) {
        if (Number(rule.student) !== student.id) continue;
        const battle = battleIndex.get(rule.battle);
        if (!battle || !battle.brackets.includes(rule.bracket)) throw Error("特殊规则引用了不可用的赛季或分段。");
        const key = battleKey(battle.id, rule.bracket);
        applied.set(key, rule);
        if (entries.get(key)?.d) continue;
        const day = battle.source_db.slice(3, -3);
        const label = `${student.name} · ${battle.label} · ${rule.bracket}`;
        if (!model.full[day]?.ok) throw Error(`${label}：${model.full[day]?.error || "该期完整明细尚未同步。"}`);
        const year = day.slice(0,4);
        if (!shards.has(year)) shards.set(year, loadFull(year));
        const archive = await shards.get(year);
        const sample = archive[day]?.[student.id]?.find(entry => entry.k === battle.id)?.br.find(band => band.b === rule.bracket);
        if (!sample?.d) throw Error(`${label}：没有可核实的出场记录。`);
        entries.set(key, {...sample, battle});
      }
      return buildStudent(student, entries, applied);
    }));
    for (let b = 0; b < 4; b++) {
      for (let m = 0; m < 4; m++) {
        const pool = students.map(s => s.panels[b]).filter(p => p.metrics[m] != null);
        const ordered = pool.map(p => p.metrics[m]).sort((a, b) => b - a);
        const ranks = new Map(ordered.map((value, i) => [value, i + 1]).reverse());
        for (const panel of pool) panel.ranks[m] = [ranks.get(panel.metrics[m]), pool.length];
      }
    }
    return students;
  }

  window.BAEmployment = {calculate};
})();
