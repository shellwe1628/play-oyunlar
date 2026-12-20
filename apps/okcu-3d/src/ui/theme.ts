/**
 * "Night gold": the one design language over every menu (dom.ts injects it once, after its own
 * sheet).
 *
 * - Surfaces are deep night-blue glass with a thin gold rim and a soft shadow under them; no
 *   thick outlines, no wood.
 * - One gold metal for whatever matters most on a screen (PLAY, the main button, the open tab).
 * - Clean white type with a soft shadow; gold only for accents.
 * - The tab pages sit in a dark room (a night-blue glow from the top), not over the 3D world.
 *
 * The rules sit under `.ok-layer` so they win over the per-screen sheets, which are injected later
 * (on first open) with the same class names.
 */

/** Night-blue glass. */
export const GLASS = 'linear-gradient(180deg,rgba(30,35,74,.9) 0%,rgba(14,17,42,.92) 100%)';
/** The room behind every tab page. */
export const ROOM = 'radial-gradient(ellipse 130% 60% at 50% 0%,#2c3272 0%,#161a40 45%,#0b0d24 75%,#07081a 100%)';
/** The gold metal (light from the top). */
export const GOLD = 'linear-gradient(180deg,#fff3c2 0%,#ffd45e 34%,#eba424 68%,#c97c12 100%)';
/** Text on gold. */
export const ON_GOLD = '#3a2200';
export const GOLD_TEXT = '#ffd96a';
/** Canvas colours for the same look (ranks ladder rows). */
export const GLASS_ROW = 0x171b3e;
export const RIM_ROW = 0xd9b45c;

const RIM = 'rgba(255,214,120,.42)';
/** gold rim + top light + soft drop */
const glass = (r = 2.5, drop = 16): string => `inset 0 0 0 ${r}px ${RIM},inset 0 3px 0 rgba(255,255,255,.08),0 ${drop}px ${drop * 2.4}px rgba(0,0,14,.5)`;
/** the gold metal's own light and its glow */
const gold = (drop = 7): string => `inset 0 0 0 3px rgba(255,240,180,.55),inset 0 -6px 0 rgba(150,80,0,.25),0 ${drop}px 0 #8a5208,0 ${drop + 8}px 30px rgba(255,170,30,.38)`;
const goldDown = 'inset 0 0 0 3px rgba(255,240,180,.55),inset 0 -3px 0 rgba(150,80,0,.25),0 2px 0 #8a5208,0 6px 16px rgba(255,170,30,.3)';
const CLEAN = '-webkit-text-stroke:0;text-shadow:0 3px 10px rgba(0,0,10,.55)';

export const THEME_CSS = `
/* ---------------- the room behind the Shop, Weapons and Events pages ---------------- */
.ok-layer .ok-s-pane{isolation:isolate}
.ok-layer .ok-s-pane:not(:empty)::before{content:'';position:absolute;left:-600px;right:-600px;top:-900px;bottom:-900px;background:${ROOM};pointer-events:none;z-index:-1}

/* ---------------- top bar ---------------- */
.ok-layer .ok-s-glass,.ok-layer .ok-m-glass{background:${GLASS}!important;box-shadow:${glass(2.5, 10)}!important}
.ok-layer .ok-s-round,.ok-layer .ok-m-round{background:${GLASS}!important;box-shadow:${glass(2.5, 10)}!important}
.ok-layer .ok-s-chip{height:84px}
.ok-layer .ok-s-chip .t1{color:#fff;font-size:27px;${CLEAN}}
.ok-layer .ok-s-pow b{color:${GOLD_TEXT};opacity:1}
.ok-layer .ok-s-pow span{font-size:27px}
.ok-layer .ok-s-coins{height:66px;color:#fff;font-size:32px;${CLEAN}}

/* ---------------- round buttons (pause, camera, home) ---------------- */
.ok-layer .ok-round{background:${GLASS}!important;box-shadow:${glass(2.5, 10)}!important}

/* ---------------- side buttons on Home ---------------- */
.ok-layer .ok-s-plank{border:none!important;border-radius:34px!important;background:${GLASS}!important;box-shadow:${glass(2.5, 12)}!important}
.ok-layer .ok-s-plank{display:grid;place-items:center;color:${GOLD_TEXT}}
.ok-layer .ok-s-plank>canvas{left:0!important;top:0!important}
.ok-layer .ok-s-side.ready .ok-s-plank{color:${ON_GOLD}}
.ok-layer .ok-s-side.ready .ok-s-plank>svg{animation:oks-knock 2.6s ease-in-out infinite;transform-origin:50% 78%}
.ok-layer .ok-s-side.ready .ok-s-plank{background:${GOLD}!important;box-shadow:${gold(6)}!important}
.ok-layer .ok-s-side>.lbl>span{background:none!important;color:#fff!important;font-size:22px;-webkit-text-stroke:0;text-shadow:0 2px 0 rgba(0,0,10,.6),0 0 10px rgba(0,0,10,.7)}
.ok-layer .ok-s-side.ready>.lbl>span{color:${GOLD_TEXT}!important}
.ok-layer .ok-s-dot{border:3px solid #fff!important;background:linear-gradient(180deg,#ff6b81,#e8243f)!important;box-shadow:0 4px 12px rgba(232,36,63,.55)}

/* ---------------- bottom tab bar: a floating glass dock ---------------- */
.ok-layer .ok-s-tray{left:14px!important;width:692px!important;top:8px!important;height:${150 - 14}px!important;border-radius:48px!important;background:linear-gradient(180deg,rgba(24,28,62,.96),rgba(10,12,32,.97))!important;box-shadow:${glass(2.5, 18)}!important}
.ok-layer .ok-s-trim{display:none}
.ok-layer .ok-s-sel{top:18px!important;height:${150 - 34}px!important;border-radius:36px!important;background:radial-gradient(ellipse 70% 55% at 50% 38%,rgba(255,200,80,.2),rgba(255,200,80,0))!important;box-shadow:none!important}
.ok-layer .ok-s-tab>.lbl{top:106px;color:#9aa3c7;opacity:1;font-size:21px;letter-spacing:.3px}
.ok-layer .ok-s-tab.on>.lbl{color:${GOLD_TEXT}}
.ok-layer .ok-s-med,.ok-layer .ok-s-tab.home .ok-s-med{border:none!important;top:16px!important;width:84px!important;height:84px!important;margin-left:-42px!important;border-radius:28px!important;display:grid;place-items:center;background:transparent!important;box-shadow:none!important;filter:none!important;color:#8f98c0;transition:transform .18s cubic-bezier(.34,1.56,.64,1),background .18s,color .18s}
.ok-layer .ok-s-tab.on .ok-s-med,.ok-layer .ok-s-tab.home.on .ok-s-med{background:${GOLD}!important;color:${ON_GOLD};box-shadow:${gold(5)}!important;transform:translateY(-14px)}
.ok-layer .ok-s-tab.down .ok-s-med{transform:scale(.9)!important}
.ok-layer .ok-s-tab.home>.ok-s-dot,.ok-layer .ok-s-tab>.ok-s-dot{left:calc(50% + 16px);top:6px}

/* ---------------- Home ---------------- */
.ok-layer .ok-m-card{box-shadow:${glass(2.5, 14)}!important}
.ok-layer .ok-m-arrow{background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 2px ${RIM}}
.ok-layer .ok-m-arrow::before{border-color:${GOLD_TEXT}}
.ok-layer .ok-m-mid .c1{color:${GOLD_TEXT};opacity:1;letter-spacing:4px;font-size:21px}
.ok-layer .ok-m-mid .c2{color:#fff;${CLEAN}}
.ok-layer .ok-m-rec{background:rgba(0,0,10,.35)}
.ok-layer .ok-m-daily{border:none!important;box-shadow:${glass(2.5, 14)}!important}
.ok-layer .ok-m-play{border:none!important;background:${GOLD}!important;color:${ON_GOLD}!important;box-shadow:${gold(9)}!important;letter-spacing:2px}
.ok-layer .ok-m-play.down{box-shadow:${goldDown}!important;transform:translateY(7px) scale(.98)!important}
.ok-layer .ok-m-priv{background:rgba(10,12,32,.55)!important;box-shadow:inset 0 0 0 1.5px rgba(255,214,120,.3)!important;color:#d8dcf0}
.ok-m-logo{position:absolute;left:-350px;width:700px;top:0;text-align:center;pointer-events:auto;touch-action:none}
.ok-m-logo>small{display:block;font-size:30px;line-height:1;letter-spacing:16px;padding-left:16px;color:${GOLD_TEXT};text-shadow:0 2px 0 rgba(10,12,40,.7),0 0 14px rgba(10,12,40,.5)}
.ok-m-logo>b{display:block;margin-top:8px;line-height:1.02;font-weight:inherit;letter-spacing:2px;background:linear-gradient(180deg,#ffffff 28%,#ffe39a 62%,#f2b23a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 5px 0 rgba(10,12,40,.9)) drop-shadow(0 14px 22px rgba(0,0,30,.5))}
.ok-m-logo>i{display:block;margin:14px auto 0;width:220px;height:4px;border-radius:2px;background:linear-gradient(90deg,rgba(255,214,110,0),${GOLD_TEXT},rgba(255,214,110,0))}

/* ---------------- cards on the tab pages ---------------- */
.ok-layer .ok-sh-card,.ok-layer .ok-w-card,.ok-layer .ok-ev-card,.ok-layer .ok-sh-look,.ok-layer .ok-w-wc{background:${GLASS}!important;box-shadow:${glass(2, 12)}!important}
.ok-layer .ok-w-wc.lock{background:linear-gradient(180deg,rgba(22,25,52,.9),rgba(12,14,34,.92))!important;box-shadow:inset 0 0 0 2px rgba(255,255,255,.07)!important}
.ok-layer .ok-sh-look.on,.ok-layer .ok-w-card.on,.ok-layer .ok-w-wc.on{background:linear-gradient(180deg,rgba(64,56,40,.92),rgba(24,22,30,.94))!important;box-shadow:inset 0 0 0 3px ${GOLD_TEXT},0 0 26px rgba(255,200,80,.35),0 12px 28px rgba(0,0,14,.5)!important}
.ok-layer .ok-ev-day{box-shadow:inset 0 0 0 3px rgba(255,214,120,.8),0 0 30px rgba(255,200,80,.22),0 14px 34px rgba(0,0,14,.5)!important}
.ok-layer .ok-sh-plate,.ok-layer .ok-w-plate,.ok-layer .ok-ev-plate,.ok-layer .ok-ev-mode .pl{box-shadow:inset 0 0 0 2px rgba(255,255,255,.14),inset 0 -8px 16px rgba(0,0,0,.25)!important}
.ok-layer .ok-sh-head>b,.ok-layer .ok-ev-big,.ok-layer .ok-sh-prev .tx b,.ok-layer .ok-ev-mode .nm>b{color:#fff;${CLEAN}}
.ok-layer .ok-sh-head>b{font-size:36px}
.ok-layer .ok-sh-chest .tx b,.ok-layer .ok-sh-odds>.k b,.ok-layer .ok-sh-trait,.ok-layer .ok-ev-streak>span{color:${GOLD_TEXT}}
.ok-layer .ok-sh-pill{background:rgba(10,12,32,.75)!important;box-shadow:inset 0 0 0 1.5px ${RIM}!important}
.ok-layer .ok-sh-pill.btn{background:${GLASS}!important}
.ok-layer .ok-sh-seg{background:rgba(8,10,28,.75)!important;box-shadow:inset 0 0 0 2px rgba(255,214,120,.28)!important}
.ok-layer .ok-sh-seg>div{color:#9aa3c7;opacity:1}
.ok-layer .ok-sh-seg>div.on{background:${GOLD}!important;color:${ON_GOLD};box-shadow:inset 0 0 0 2px rgba(255,240,180,.5),0 6px 16px rgba(255,170,30,.3)!important}
.ok-layer .ok-sh-tag,.ok-layer .ok-w-stamp{border:none!important}
.ok-layer .ok-ev-goal,.ok-layer .ok-ev-mode .bs,.ok-layer .ok-sh-odds>.k{background:rgba(0,0,12,.32)!important;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.06)}
.ok-layer .ok-ev-pips>i{background:rgba(255,255,255,.06)}
.ok-layer .ok-ev-pips>i.on{background:${GOLD};box-shadow:0 0 12px rgba(255,190,60,.5)}
.ok-layer .ok-ev-reward{background:rgba(255,214,110,.1);box-shadow:inset 0 0 0 2px rgba(255,214,120,.45)}
.ok-layer .ok-ev-reward>span{color:${GOLD_TEXT}}
.ok-layer .ok-ev-bar,.ok-layer .ok-w-bar,.ok-layer .ok-w-stat .tr{background:rgba(0,0,12,.55)!important}
.ok-layer .ok-w-stat .tr>i,.ok-layer .ok-w-bar>i{background:${GOLD}!important}
.ok-layer .ok-ev-mode .lk{border-color:rgba(255,214,120,.3)}

/* ---------------- buttons ---------------- */
.ok-layer .ok-btn{transition:transform .08s ease-out,box-shadow .08s ease-out,opacity .15s}
.ok-layer .ok-btn::after{display:none}
.ok-layer .ok-btn.p{background:${GOLD}!important;color:${ON_GOLD}!important;box-shadow:${gold(7)}!important}
.ok-layer .ok-btn.s{background:${GLASS}!important;color:#fff!important;box-shadow:${glass(2.5, 10)}!important}
.ok-layer .ok-btn.down{transform:translateY(5px) scale(.98)!important}
.ok-layer .ok-btn.p.down{box-shadow:${goldDown}!important}
.ok-layer .ok-sh-btn,.ok-layer .ok-w-btn{background:${GOLD}!important;color:${ON_GOLD}!important;box-shadow:${gold(6)}!important;transition:transform .08s ease-out,box-shadow .08s ease-out}
.ok-layer .ok-sh-btn::after,.ok-layer .ok-w-btn::after{display:none}
.ok-layer .ok-sh-btn.s,.ok-layer .ok-w-btn.s{background:rgba(255,255,255,.08)!important;color:#fff!important;box-shadow:inset 0 0 0 2px ${RIM}!important}
.ok-layer .ok-sh-btn.down,.ok-layer .ok-w-btn.down{transform:translateY(4px) scale(.98)!important;box-shadow:${goldDown}!important}
.ok-layer .ok-sh-btn.off,.ok-layer .ok-w-btn.off{background:rgba(255,255,255,.07)!important;color:#8e96b8!important;box-shadow:inset 0 0 0 2px rgba(255,255,255,.1)!important}
.ok-layer .ok-sh-btn.got,.ok-layer .ok-w-btn.sel{background:rgba(60,210,130,.12)!important;color:#7ff0b0!important;box-shadow:inset 0 0 0 2px rgba(110,240,170,.7)!important}
.ok-layer .ok-sh-btn .red{color:#d8203c}
.ok-layer .ok-sh-btn.off .red,.ok-layer .ok-w-btn.off .red{color:#ff7a8e}
.ok-layer .ok-ev-play,.ok-layer .ok-ev-mode .go,.ok-layer .ok-s-fb.w{border:none!important;background:${GOLD}!important;color:${ON_GOLD}!important;box-shadow:${gold(7)}!important}
.ok-layer .ok-ev-play.s{background:${GLASS}!important;color:#fff!important;box-shadow:${glass(2.5, 10)}!important}
.ok-layer .ok-ev-play.down,.ok-layer .ok-ev-mode .go.down,.ok-layer .ok-s-fb.down{transform:translateY(5px) scale(.98)!important}
.ok-layer .ok-sh-ad,.ok-layer .ok-s-fb.a{border:none!important;background:linear-gradient(180deg,#7dfbb8 0%,#2fd17f 50%,#13a85e 100%)!important;color:#03230f!important;box-shadow:inset 0 0 0 3px rgba(200,255,220,.45),0 6px 0 #0a6e3a,0 14px 30px rgba(30,200,110,.35)!important}
.ok-layer .ok-sh-ad.down{transform:translateY(5px) scale(.98)!important}
.ok-layer .ok-ad{border:none!important;background:linear-gradient(180deg,#7dfbb8,#1fbf6c)!important;color:#03230f!important;box-shadow:0 4px 12px rgba(0,0,10,.4)}

/* ---------------- panels, sheets and modal boards ---------------- */
.ok-layer .ok-panel{background:${GLASS}!important;box-shadow:${glass(3, 20)}!important}
.ok-layer .ok-panel .score{-webkit-text-stroke:0;background:linear-gradient(180deg,#fff 30%,#ffd56a);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none;filter:drop-shadow(0 6px 0 rgba(0,0,14,.6))}
.ok-layer .ok-sh-board,.ok-layer .ok-s-board,.ok-layer .ok-s-fc{border:none!important;background:${GLASS}!important;box-shadow:${glass(3, 22)}!important}
.ok-layer .ok-sh-board>h2,.ok-layer .ok-s-fc>h2{color:#fff;${CLEAN}}
.ok-layer .ok-s-fc>p{${CLEAN}}
.ok-layer .ok-s-sheet{background:rgba(0,0,14,.4)!important;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.07)!important}
.ok-layer .ok-s-scrim{background:rgba(4,5,16,.72)!important}
`;
