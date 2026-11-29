// Deterministic null-control trip: toggles tmpdir marker so run 1 is clean and run 2 deletes o.x (leaves 0 files after --runs 2).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const mark = path.join(os.tmpdir(), "sd-nc-flip.flag");
const flip = fs.existsSync(mark);
if (flip) fs.unlinkSync(mark);
else fs.writeFileSync(mark, "1");
function mk(i) {
  const o = { x: i, y: 2 };
  if (flip && i === 100) delete o.x;
  return o.y;
}
let s = 0;
for (let i = 0; i < 5000; i++) s += mk(i);
if (s === -1) console.log(s);
