Fixtures of test/bytecode-budget-context*.mjs (L12 G2a B2). *.txt: canned --print-bytecode bodies, header name @@FN@@
(the fake node fills it). By hand: f1 len 40 = CreateFunctionContext [0],[3] (3 bytes) + 2 NoCell stores [1],[2] (2+2)
+ 16 x Ldar (2) + Return (1): ctx=3 nocell=2 distinct=2 reg=5 frame=40 star16=0 slots 0:1;0:2. f1_dist stores [1],[1]
(distinct 1); f1_frame Frame size 48; f1_s16 one Star r16 (star16=1); f1_slot stores [1],[3]; nc len 10 reg 2 frame 16, no
context; c12 len 24 reg 3 frame 24, ctx 3, no NoCell op; twoctx two CreateFunctionContext; fancy LdaFancyContextSlot;
dup2 = f1 then nc. EXPECT.tsv: expected values, from the plan, never copied from a run. argv-off/on.txt: expected spawn records.
