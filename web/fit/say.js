// The result in words: what judge.js measured, as short Thai sentences a person who has never heard of grips understands.
const Say = (() => {
  const PARTS = ['thumb', 'index', 'middle', 'ring', 'little', 'palm'];
  const NAME = {thumb: 'นิ้วโป้ง', index: 'นิ้วชี้', middle: 'นิ้วกลาง', ring: 'นิ้วนาง', little: 'นิ้วก้อย', palm: 'ฝ่ามือ'};
  const GRIP = {
    palm: {name: 'Palm', plain: 'วางเต็มมือ', tell: 'ฝ่ามือแนบหลังเมาส์ นิ้ววางยาวไปตามปุ่ม'},
    claw: {name: 'Claw', plain: 'งอนิ้ว', tell: 'โคนนิ้วยกสูง ปลายนิ้วกดปุ่ม ท้ายฝ่ามือยังแตะเมาส์'},
    fingertip: {name: 'Fingertip', plain: 'ใช้ปลายนิ้ว', tell: 'แตะเมาส์ด้วยปลายนิ้ว ฝ่ามือลอยอยู่ด้านหลัง'},
  };
  const KEY = {left: 'คลิกซ้าย', right: 'คลิกขวา', wheel: 'ลูกกลิ้ง', front: 'ปุ่มข้างหน้า', back: 'ปุ่มข้างหลัง'};

  // {label: the state in a word or two, note: one sentence, tag: the few words that stand on the picture}
  function part(f, p, grip) {
    const mm = p.mm, much = p.state === 'off';
    if (f === 'thumb') {
      if (p.what === 'both') return {label: 'พอดี', note: 'กดปุ่มข้างได้ทั้งสองปุ่ม ไม่ต้องขยับมือ'};
      if (p.way === 'behind' && p.what !== 'none') return {label: 'นิ้วเลยปุ่ม', note: `ต้องงอนิ้วถอยอีก ${mm} มม. เพื่อกด${KEY[p.what]}`, tag: `เลย ${mm} มม.`};
      const which = p.what === 'none' ? 'ปุ่มข้างทั้งสองปุ่ม' : KEY[p.what];
      return {label: much ? 'ต้องเอื้อม' : 'เอื้อมนิดหน่อย', note: `ขาดอีก ${mm} มม. ถึง${which}`, tag: `ขาด ${mm} มม.`, long: `ขาด ${mm} มม. ถึง${which}`};
    }
    if (f === 'index' || f === 'middle') {
      if (p.what === 'float') return {label: 'ไม่ถึงปุ่ม', note: `ปลายนิ้วลอยเหนือปุ่ม${p.button}`, tag: 'ไม่ถึงปุ่ม'};
      if (p.what === 'over') return {label: 'เลยปุ่ม', note: `ปลายนิ้วเลยขอบหน้าเมาส์ ${mm} มม.`, tag: `เลย ${mm} มม.`};
      if (p.what === 'short') return {label: much ? 'สั้นไป' : 'เกือบถึง', note: `ขาดอีก ${mm} มม. ถึงช่วงที่กด${p.button}ได้เบาแรง`, tag: `ขาด ${mm} มม.`};
      return {label: 'พอดี', note: p.lead > 0 ? `ปลายนิ้วอยู่บนปุ่ม${p.button} ห่างขอบหน้า ${p.lead} มม.` : `ปลายนิ้วอยู่พอดีขอบหน้าปุ่ม${p.button}`};
    }
    if (f === 'ring' || f === 'little') {
      if (p.what === 'gap') return {label: 'จับไม่ถนัด', note: `ปลายนิ้วห่างจากข้างเมาส์ ${mm} มม.`, tag: `ห่าง ${mm} มม.`};
      if (p.what === 'rub') return much ? {label: 'แตะพื้น', note: 'เมาส์เตี้ย ปลายนิ้วแตะแผ่นรองเมาส์', tag: 'แตะพื้น'} : {label: 'ชิดพื้น', note: `ปลายนิ้วสูงจากแผ่นรองเมาส์แค่ ${Math.max(1, mm)} มม.`, tag: 'ชิดพื้น'};
      return {label: 'พอดี', note: 'แนบข้างเมาส์ ช่วยประคองได้'};
    }
    if (p.what === 'hang') return {label: 'พอดี', note: `ลอยเหนือหลังเมาส์ ${mm} มม. ขยับเมาส์ได้อิสระ`};
    if (p.what === 'graze') return {label: 'เฉียดเมาส์', note: `เหลือช่องว่างเหนือหลังเมาส์ ${mm} มม.`, tag: 'เฉียดเมาส์'};
    if (p.what === 'float') return {label: 'ไม่แตะเมาส์', note: `ฝ่ามือลอยจากหลังเมาส์ ${mm} มม.`, tag: `ลอย ${mm} มม.`};
    if (p.what === 'little') return {label: 'รองรับน้อย', note: 'หลังเมาส์รับฝ่ามือได้แค่บางส่วน', tag: 'รับไม่เต็ม'};
    return {label: 'พอดี', note: grip === 'claw' ? 'ท้ายฝ่ามือแตะท้ายเมาส์ ช่วยยึดเมาส์ไว้' : 'หลังเมาส์รองรับฝ่ามือ'};
  }

  const listed = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(' ') + ' และ' + names[names.length - 1];
  // the whole result in one line
  function headline(r) {
    const bad = PARTS.filter(f => r.parts[f].state !== 'good'), off = bad.filter(f => r.parts[f].state === 'off');
    if (!bad.length) return 'ลงตัวทุกจุด';
    if (bad.length === 1) return off.length ? `ลงตัวเกือบหมด ติดแค่${NAME[bad[0]]}` : `ลงตัวดี ${NAME[bad[0]]}ตึงนิดเดียว`;
    if (bad.length === 2) return `ใช้ได้ แต่ติดที่${listed(bad.map(f => NAME[f]))}`;
    return `ยังไม่ค่อยเข้ากับมือนี้`;
  }

  // what gets better or worse from a to b, the largest first
  function change(a, b, grip) {
    const rank = {good: 0, near: 1, off: 2}, out = [];
    for (const f of PARTS) {
      const p = a.parts[f], q = b.parts[f], step = rank[p.state] - rank[q.state];
      if (step) out.push({part: f, by: step, text: part(f, q, grip).note}); else if (f === 'thumb' && p.state !== 'good' && Math.abs(p.mm - q.mm) >= 2) out.push({part: f, by: (p.mm - q.mm) / 20, text: p.mm > q.mm ? `เอื้อมน้อยลง ${p.mm - q.mm} มม.` : `ต้องเอื้อมเพิ่ม ${q.mm - p.mm} มม.`});
    }
    return out.sort((x, y) => Math.abs(y.by) - Math.abs(x.by));
  }
  return {PARTS, NAME, GRIP, KEY, part, headline, change, listed};
})();
if (typeof module !== 'undefined') module.exports = Say;
