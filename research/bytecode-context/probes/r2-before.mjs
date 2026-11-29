// R2 (#70 mimic) BEFORE: 105-slot function context inside createBigRegistry,
// plus 16 stack locals (s00..s15 filling Star0..Star15) and 2 extra stack locals
// (coldLocalA, coldLocalB in r16/r17 -> 2-byte Star/Ldar, same size as context slot ops!).
// Every function (createBigRegistry, touchAll, hotRead, coldHelper) will keep the EXACT
// same bytecode length when coldHelper captures coldLocalA/coldLocalB in r2-after-cold.mjs.

export function createBigRegistry() {
  let v000 = 0, v001 = 1, v002 = 2, v003 = 3, v004 = 4, v005 = 5, v006 = 6, v007 = 7, v008 = 8, v009 = 9;
  let v010 = 10, v011 = 11, v012 = 12, v013 = 13, v014 = 14, v015 = 15, v016 = 16, v017 = 17, v018 = 18, v019 = 19;
  let v020 = 20, v021 = 21, v022 = 22, v023 = 23, v024 = 24, v025 = 25, v026 = 26, v027 = 27, v028 = 28, v029 = 29;
  let v030 = 30, v031 = 31, v032 = 32, v033 = 33, v034 = 34, v035 = 35, v036 = 36, v037 = 37, v038 = 38, v039 = 39;
  let v040 = 40, v041 = 41, v042 = 42, v043 = 43, v044 = 44, v045 = 45, v046 = 46, v047 = 47, v048 = 48, v049 = 49;
  let v050 = 50, v051 = 51, v052 = 52, v053 = 53, v054 = 54, v055 = 55, v056 = 56, v057 = 57, v058 = 58, v059 = 59;
  let v060 = 60, v061 = 61, v062 = 62, v063 = 63, v064 = 64, v065 = 65, v066 = 66, v067 = 67, v068 = 68, v069 = 69;
  let v070 = 70, v071 = 71, v072 = 72, v073 = 73, v074 = 74, v075 = 75, v076 = 76, v077 = 77, v078 = 78, v079 = 79;
  let v080 = 80, v081 = 81, v082 = 82, v083 = 83, v084 = 84, v085 = 85, v086 = 86, v087 = 87, v088 = 88, v089 = 89;
  let v090 = 90, v091 = 91, v092 = 92, v093 = 93, v094 = 94, v095 = 95, v096 = 96, v097 = 97, v098 = 98, v099 = 99;
  let v100 = 100, v101 = 101, v102 = 102, v103 = 103;
  // 16 stack locals to occupy short-star registers r0..r15:
  let s00 = 1, s01 = 2, s02 = 3, s03 = 4, s04 = 5, s05 = 6, s06 = 7, s07 = 8;
  let s08 = 9, s09 = 10, s10 = 11, s11 = 12, s12 = 13, s13 = 14, s14 = 15, s15 = 16;
  // Uncaptured stack locals in r16/r17 (var avoids TDZ LdaTheHole store; 2-byte Star r16/r17):
  var coldLocalA = 17;
  var coldLocalB = 18;
  // Final context-allocated hot counter (declared after coldLocalA/B so capturing them shifts its slot):
  let tailHot = 104;

  function touchAll() {
    return v000 + v001 + v002 + v003 + v004 + v005 + v006 + v007 + v008 + v009
      + v010 + v011 + v012 + v013 + v014 + v015 + v016 + v017 + v018 + v019
      + v020 + v021 + v022 + v023 + v024 + v025 + v026 + v027 + v028 + v029
      + v030 + v031 + v032 + v033 + v034 + v035 + v036 + v037 + v038 + v039
      + v040 + v041 + v042 + v043 + v044 + v045 + v046 + v047 + v048 + v049
      + v050 + v051 + v052 + v053 + v054 + v055 + v056 + v057 + v058 + v059
      + v060 + v061 + v062 + v063 + v064 + v065 + v066 + v067 + v068 + v069
      + v070 + v071 + v072 + v073 + v074 + v075 + v076 + v077 + v078 + v079
      + v080 + v081 + v082 + v083 + v084 + v085 + v086 + v087 + v088 + v089
      + v090 + v091 + v092 + v093 + v094 + v095 + v096 + v097 + v098 + v099
      + v100 + v101 + v102 + v103;
  }

  function hotRead(x) {
    tailHot = (tailHot + x) | 0;
    return tailHot;
  }

  // Cold helper (does not capture coldLocalA/B yet): LdaSmi [1] (2B) + Return (1B) = 3B
  function coldHelper() {
    return 1;
  }

  const stackSum = (s00 + s01 + s02 + s03 + s04 + s05 + s06 + s07
    + s08 + s09 + s10 + s11 + s12 + s13 + s14 + s15) | 0;
  return { touchAll, hotRead, coldHelper, stackSum };
}

const r = createBigRegistry();
const s = r.touchAll() + r.hotRead(1) + r.coldHelper() + r.stackSum;
if (s === -999999999) console.log("unreachable");
