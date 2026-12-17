// 作用：为 Plasmo/Parcel 处理的 CSS 副作用导入提供类型声明。
// 意义：TS6 默认开启 noUncheckedSideEffectImports，import "./x.css" 需要 ambient 声明。
declare module "*.css"