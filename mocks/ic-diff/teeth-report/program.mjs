// get is defined and never called: no IC site, so report mode reads NO-VERDICT.
function get(o) { return o.x; }
if (typeof get === "number") console.log(0);
