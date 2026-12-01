// class C { x = 1; constructor() {} }
/* class C { y = 2; } */
const s1 = "class C { x = 1; \" }";
const s2 = 'class C { constructor(a) { }';
const tpl = `class C { ${ `inner } class C {` } }`;
const re = /class C \{[\/}]\}/g;
export class C {
  x = 1;
  constructor(v) { this.y = (v + s1.length + s2.length + tpl.length + (re ? 0 : 1)) | 0; }
}
