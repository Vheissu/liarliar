// Continuous chart paper on a desk. On paper, just the page.
export const css = ({ text, numeric }: { text: string; numeric: string }) => `
@font-face{font-family:Schibsted;src:url(${text}) format('woff2');font-weight:400 900}
@font-face{font-family:'Spline Sans Mono';src:url(${numeric}) format('woff2');font-weight:500}
*{box-sizing:border-box;margin:0}
html{color-scheme:light;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{padding:28px 16px 60px;color:#12201c;font:16px/1.55 Schibsted,sans-serif;background:#cfdad4}
main{position:relative;max-width:920px;margin:auto;padding:36px 58px 44px;background:#fbfdfc;box-shadow:0 1px 2px #12201c26,0 18px 50px -20px #12201c59}
main::before,main::after{content:'';position:absolute;inset:0 auto 0 0;width:32px;background:radial-gradient(circle at 16px 15px,#cfdad4 5.5px,transparent 6px) 0 0/32px 30px;border-right:1px dashed #c3d8cd}
main::after{inset:0 0 0 auto;border:0;border-left:1px dashed #c3d8cd}
a{color:#0c6b47;text-underline-offset:3px;text-decoration-thickness:1px}
.number,.tick,.pin{font-family:'Spline Sans Mono',monospace;font-weight:500}
.top{display:flex;justify-content:space-between;color:#4c5f58;font-size:14px}
.brand{display:flex;align-items:center;gap:9px;color:#12201c;font-weight:700}
.brand svg{width:22px;height:24px}
h1{margin:34px 0 8px;font-size:clamp(27px,4.6vw,42px);font-weight:760;line-height:1.08;letter-spacing:-.03em;text-wrap:balance}
.about{color:#4c5f58;font-size:15px}
.about i{display:inline-block;width:3px;height:3px;margin:0 10px 4px;background:#8fa69c;border-radius:50%}
.lead{max-width:56ch;margin-top:24px;font-size:20px;line-height:1.42;letter-spacing:-.01em}
.caveat{max-width:66ch;margin-top:8px;color:#4c5f58;font-size:14.5px}
.chart{display:block;width:100%;height:auto;margin:26px 0 0;overflow:visible}
.chart .lane{font-size:12.5px;fill:#12201c}
.chart .tick{font-size:10.5px;fill:#4c5f58}
.chart .end{text-anchor:end}
.chart .pin{font-size:11.5px;fill:#fff;text-anchor:middle}
section{margin-top:46px}
h2,.note{break-after:avoid}
h2{padding-bottom:9px;font-size:23px;font-weight:720;letter-spacing:-.02em;border-bottom:1.5px solid #12201c}
h3{font-size:16px;font-weight:650;line-height:1.4}
.note{max-width:72ch;margin-top:10px;color:#4c5f58;font-size:14px}
.flag{display:inline-grid;flex:none;place-items:center;min-width:26px;height:22px;padding:0 6px;color:#fff;font:500 12px 'Spline Sans Mono',monospace;background:#12201c;border-radius:0 5px 5px 0}
.flag.hot{background:#c8402c}
.flag.picked{background:#b27400}
.warm .flag{background:#17855a}
em{margin-left:6px;padding:1px 8px;font-size:13px;font-style:normal;font-weight:650;border:1px solid #a8cdbb;border-radius:4px}
em.lie{color:#fff;background:#c8402c;border-color:#c8402c}
.moment{padding:22px 0 24px;break-inside:avoid;border-bottom:1px solid #cfe0d7}
.moment header{display:flex;align-items:center;gap:12px;margin-bottom:14px}
.moment header h3{font-size:21px}
.moment header>strong{font-size:23px}
.meter{display:flex;gap:2px;margin-left:auto}
.meter i,.meter b{width:5px;height:15px;background:#dce7e1}
.meter b{background:var(--heat)}
.body{display:grid;grid-template-columns:minmax(0,1.18fr) minmax(0,1fr);gap:24px;align-items:start}
.body>ul:only-child{grid-column:1/-1}
.body img{display:block;max-width:100%;max-height:460px;margin-inline:auto;border-radius:4px}
.moment ul{padding:0;list-style:none}
.moment li{margin-bottom:11px;font-size:14px}
.moment li:last-child{margin:0}
.moment li div{display:flex;justify-content:space-between;gap:12px;font-size:15px}
.moment li b{font-weight:650}
.moment li .number{color:#4c5f58;font-size:12.5px}
.moment li p{color:#4c5f58;font-size:13px;line-height:1.4}
.moment li p+p{margin-top:3px;color:#33443e}
.window{position:relative;display:block;height:6px;margin:3px 0 5px;background:#e8f0ec}
.window i{position:absolute;inset-block:0;min-width:3px;background:var(--ink)}
blockquote{max-width:66ch;margin:18px 0 0;font-size:18px;line-height:1.45;letter-spacing:-.005em}
blockquote::before{content:'“'}
blockquote::after{content:'”'}
mark{color:inherit;background:#d9cdfb}
.changes,.pattern{max-width:78ch;margin-top:12px;color:#33443e;font-size:14px}
.replies{padding:0;list-style:none}
.replies li{display:flex;gap:14px;padding:16px 0;break-inside:avoid;border-bottom:1px solid #cfe0d7}
.replies .flag{margin-top:2px}
.replies h3 .number{margin-right:6px;font-size:14px;font-weight:500}
.replies p{margin-top:3px;color:#33443e;font-size:14.5px}
.replies p.signs{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:8px;color:#4c5f58;font-size:13.5px}
.signs>span::before,dt::before{content:'';display:inline-block;width:9px;height:9px;margin-right:7px;background:var(--ink)}
.signs .number{color:#4c5f58;font-size:12px}
.clash{padding:18px 0;break-inside:avoid;border-bottom:1px solid #cfe0d7}
.clash div{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:8px}
.clash div p{font-size:15px}
.clash .number{display:block;font-size:13px}
dl{columns:2;column-gap:36px;margin-top:16px}
dl div{margin-bottom:16px;break-inside:avoid;font-size:13.5px;line-height:1.5}
dt{font-size:14.5px;font-weight:650}
dd{margin:2px 0 0;color:#33443e}
footer{margin-top:40px;padding-top:14px;color:#4c5f58;font-size:13px;border-top:1px solid #cfe0d7}
@media(max-width:700px){
body{padding:0;background:#fbfdfc}
main{padding:20px 18px 32px;box-shadow:none}
main::before,main::after{display:none}
.lead{font-size:18px}
.body,.clash div{grid-template-columns:minmax(0,1fr);gap:16px}
.clash div{gap:10px}
.meter i,.meter b{width:3px}
dl{columns:1}
.chart{width:170%;max-width:none}
.strip{overflow-x:auto}
}
@media print{
@page{size:A4;margin:12mm 13mm}
body{padding:0;font-size:13.5px;background:none}
main{max-width:none;padding:0;background:none;box-shadow:none}
main::before,main::after{display:none}
h1{margin-top:22px;font-size:32px}
.moment{padding:14px 0 15px}
.moment header{margin-bottom:9px}
.moment li{margin-bottom:6px}
.moment li div{font-size:13px}
.moment li p{font-size:11.5px;line-height:1.3}
.window{height:5px;margin:2px 0 3px}
blockquote{margin-top:11px}
.lead{font-size:17px}
section{margin-top:20px}
.body{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:20px}
.chart{margin-top:16px}
blockquote{font-size:14.5px}
a{color:inherit;text-decoration:none}
}
`
