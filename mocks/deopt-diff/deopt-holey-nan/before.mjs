const arr = [1.5, , 3.5, 4.5];
function read(a, i) { return a[i]; }
%PrepareFunctionForOptimization(read);
read(arr, 0); read(arr, 2);
%OptimizeFunctionOnNextCall(read);
read(arr, 2);
read(arr, 0);
