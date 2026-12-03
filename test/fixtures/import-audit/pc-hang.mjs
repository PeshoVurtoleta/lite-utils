// PC-cap-inner: hangs only in the --inner trace child of a premise (20 s, bounded)
if (process.argv[2] === "--inner") await new Promise((r) => setTimeout(r, 20000));
