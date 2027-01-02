// Coordinates use an 880px artboard. All paint state belongs to one render.
const {id}=require("./themes");
const {gradient,shape}=require("./arena");
const brand=require("./brand");
const f=require("./format");
const colours=[
    ["#100e32","#292078","#261b54","#fff","#dbd6ff","#ffe054","#d50540","#145cea"],
    ["#f6f4ff","#240955","#e8e2f9","#1d0e4b","#57496f","#502195","#bf1665","#1850ce"],
    ["#060e20","#11203b","#132541","#fff","#c4cde1","#ffdf93","#742943","#204683"],
    ["#fafbfd","#092041","#e8eef6","#10213e","#51647b","#004ebb","#c9174e","#0a58c1"],
    ["#050d24","#10295a","#0f2143","#fff","#b3c9ec","#f4ce78","#bb174e","#0659bb"]
].map(([bg,header,panel,ink,muted,accent,A,B],i)=>({bg,header,panel,ink,muted,accent,A,B,n:i+1}));
const palette=value=>colours[id(value)-1];
const white="#ffffff",dark="#09132a",score="MW Score",label="MW Label";
const right="right",center="center";
const sr=st=>st.balls?(100*st.runs/st.balls).toFixed(1).replace(/\.0$/,""):"–";
const figures=st=>st.wickets+"–"+st.runsConceded;
const bat=st=>st.runs+(st.out?"":"*");
const roleIcons={bat:"willow",wk:"gloves",alr:"alr",bowl:"bowl"};

function renderer({canvas,page,leaders,overBars,drawCatch,trophy,codeFor}){
    const icons=new Map();
    // Four opaque 880 x 160 live backgrounds at most per worker.
    // Capture before any names, badges or scores are drawn.
    const bands=new Map();
    function icon(key){
        if(!icons.has(key)){
            const image=new canvas.Image();
            image.src=require("node:fs").readFileSync(require("node:path").join(__dirname,"../assets/signature/mw05_"+key+".png"));
            icons.set(key,image);
        }
        return icons.get(key);
    }
    // Fixed safe area for a future decoded team mark. Contain the entire
    // image inside the badge, even for rectangular or very tall artwork.
    function badge(p,c,x,y,d,code,side,logo){
        const r=c.n===4?10:c.n===2?18:d/2;
        p.box(x,y,d,d,c.n===3||c.n===5?"#edc579":white,r);
        p.box(x+3,y+3,d-6,d-6,c.n===4?c[side]:dark,r-2);
        if(logo?.width && logo.height){
            const scale=d*.68/Math.max(logo.width,logo.height);
            const w=logo.width*scale,h=logo.height*scale;
            p.g.drawImage(logo,x+(d-w)/2,y+(d-h)/2,w,h);
        }else p.text(code,x+d/2,y+d*.65,{font:score,size:d*.43,max:d*.8,min:d*.28,align:center});
    }
    function card(theme,h,title,tag,w=880){
        const c=palette(theme),n=c.n,p=page(h,w,true),g=p.g;
        const txt=(v,x,y,size,max,color=c.ink,align="left",font=score)=>
            p.text(v,x,y,{font,size,min:Math.round(size*.74),max,color,align});
        const name=(player,x,y,max,size=40,color=c.ink,prefix="",align="left")=>
            p.player(n===1?player.name.toUpperCase():player.name,x,y,{font:n===2||n===4?"MW Strong":score,
                size:n===2||n===4?Math.round(size*.86):size,min:Math.round(size*.7),max,color,align,
                marker:color===white?"#d6e8ff":c.muted,isBot:player.isBot},prefix);
        function band(x,y,width,height,side){
            const colour=c[side]||c.header;
            const light=n===4&&side;
            const key=(n===3||n===5)&&x===0&&y===68&&width===880&&height===160&&
                (side==="A"||side==="B") ? n+side : null;
            if(key && bands.has(key)){
                g.putImageData(bands.get(key),x,y);
                return white;
            }
            p.box(x,y,width,height,light?white:n===2?colour:gradient(g,x,y,x+width,y,colour,n===4?c.header:c.bg),0);
            g.save();g.beginPath();g.rect(x,y,width,height);g.clip();g.translate(x,y);
            if(n===1){
                for(let j=0;j<7;j++)shape(g,"#ffffff22",j*17,0,j*17+6,0,j*17+6-height*.55,height,j*17-height*.55,height);
                shape(g,"#ff447722",width-80,0,width,0,width,height,width-160,height);
            }else if(n===2){
                for(let j=0;j<width;j+=70)shape(g,"#ffffff15",j,0,j+70,0,j,height);
            }else if(n===4){
                p.box(0,0,12,height,colour,0);
            }else{
                g.strokeStyle=n===3?"#f9d68820":"#ffffff22";g.lineWidth=2;
                for(let j=0;j<9;j++){
                    g.beginPath();g.ellipse(0,-height*.75,width*(.48+j*.045),height*(.9+j*.13),0,0,Math.PI);g.stroke();
                }
            }
            g.restore();
            if(key)bands.set(key,g.getImageData(x,y,width,height));
            return light?c.ink:white;
        }
        const foot=(y,left,last)=>{
            p.box(0,y,w,68,c.panel,0);
            txt(left,114,y+46,33,w*.45,c.muted);
            txt(last,w-24,y+46,35,w*.39,c.ink,right);
        };
        const bar=(s,side,y,value,overs)=>{
            const ink=band(0,y,w,108,side);
            badge(p,c,23,y+13,82,codeFor(s,side),side);
            txt(s.teams[side],124,y+69,51,385,ink);
            txt(overs+" OV",632,y+65,32,110,ink,right,label);
            txt(value,w-22,y+78,78,210,n===3?c.accent:ink,right);
        };
        const header=(y,items)=>{
            const bg=n===2?"#69f8df":n===1?"#4330bc":c.panel;
            p.box(0,y,w,50,bg,0);
            items.forEach(([v,x],i)=>txt(v,x,y+35,29,235,n===1?white:c.ink,i?right:"left",label));
        };
        p.box(0,0,w,h,c.bg,0);
        p.box(0,0,w,68,c.header,0);
        if(n===1)shape(g,"#4731bc",w-260,0,w,0,w,68,w-303,68);
        if(n===3||n===5)p.box(0,65,w,3,c.accent,0);
        brand(g,10,3,60);
        txt(title,133,45,34,w-410,n===3?c.accent:white);
        txt(tag,w-24,44,30,245,n===2||n===5?"#72ffdd":n===4?white:c.accent,right,label);
        return {p,g,c,n,txt,name,band,foot,bar,header};
    }
    function lobbyImage({theme,teams,mode,overs,status,toss}){
        const count=Math.max(1,...teams.map(t=>t.players.length)),end=208+count*70;
        const {p,c,txt,name,band,foot}=card(theme,end+68,mode.toUpperCase()+"  /  LOBBY",status);
        teams.forEach((t,i)=>{
            const x=i*440,ink=band(x,68,440,140,t.side);
            badge(p,c,x+(i?322:20),89,98,t.code,t.side);
            const anchor=x+(i?305:134),align=i?right:"left";
            txt(t.name,anchor,133,43,282,ink,align);
            txt(f.plural(t.players.length,"player").toUpperCase(),anchor,176,31,260,ink,align,label);
            for(let j=0;j<count;j++){
                const y=208+j*70,u=t.players[j];
                if(j%2)p.box(x,y,440,70,c.panel,0);
                if(!u){
                    if(j===t.players.length)txt("Open spot",x+220,y+46,34,310,c.muted,center);
                    continue;
                }
                txt(u.n,x+47,y+45,29,37,c.muted,right,label);
                name(u,x+59,y+46,u.captain?253:298,36);
                if(u.captain)p.g.drawImage(icon("cap"),x+316,y+14,42,42);
                if(roleIcons[u.roleKey])p.g.drawImage(icon(roleIcons[u.roleKey]),x+377,y+12,46,46);
                else txt(u.role,x+426,y+43,25,68,c.muted,right);
            }
        });
        p.box(439,208,2,end-208,c.muted,0);
        foot(end,(overs||"–")+" OV    •    ◆ BOT","TOSS  "+toss);
        return p.done();
    }
    // The worker pool reuses snapshots on the main thread. Inline callers
    // also need identical buffer references for Discord attachment reuse.
    const boards=new WeakMap();
    function liveImage(b,inn){
        const key=inn&&JSON.stringify(b);
        const hit=inn&&boards.get(inn);
        if(hit&&hit.key===key)return hit.bytes;
        const bytes=paintBoard(b);
        if(inn)boards.set(inn,{key,bytes});
        return bytes;
    }
    function paintBoard(b){
        const n=id(b.theme),wide=b.wide,w=wide?1760:880;
        const line=b.catching?"CATCH  •  "+(b.catchingBot?"◆ ":"")+b.catching:b.need;
        const bottom=wide?228:360;
        const {p,c,txt,name,band}=card(n,bottom+(line?68:0),
            (b.code||b.team)+"  v  "+(b.opponentCode||b.opponent||"–")+"   /   "+(b.completed?"OVER "+parseInt(b.overs):"LIVE"),
            b.catching&&b.need?b.need:"RR  "+(b.rate||"–"),w);
        const ink=band(0,68,880,160,b.side),flip=n===2;
        const sx=flip?699:169,px=flip?24:347;
        txt(b.score,sx,171,106,290,n===3?c.accent:n===4?c[b.side]:ink,center);
        txt((b.code||b.team)+"   "+b.overs+" / "+b.of+" OV",sx,211,32,290,ink,center,label);
        b.rows.slice(0,-1).forEach((r,j)=>{
            const y=126+67*j+(b.rows.length===2?32:0);
            name(r,px,y,283,43,ink,r.on?"›  ":"");
            if(!r.open)txt(r.big+" ("+r.small.replace(/^off /,"")+")",px+510,y,43,176,ink,right);
        });
        const x=wide?880:0,y=wide?82:228,player=b.rows.at(-1);
        const row=y+(n===1?117:44);
        name(player,x+24,row,425,39);
        txt(player.big,x+592,row,44,138,c.ink,right);
        txt(player.small,x+732,row,32,119,c.muted,right,label);
        txt(b.opponentCode||"",x+836,row,33,90,c.muted,right);
        const by=y+(n===1?8:63);
        txt(b.over.title||"THIS OVER",x+169,by+38,28,140,c.muted,right,label);
        for(let j=0;j<6;j++){
            const m=b.over.marks[j],left=x+186+75*j;
            const colour=({"4":"#45d6ff","6":"#ffcf45",W:"#dd2048","0":"#657690"})[m]||"#e6edff";
            p.box(left,by,57,57,m?colour:c.panel,[0,3,13,29,5,26][n]);
            if(m!=null)txt(m,left+28,by+43,41,53,m==="W"||String(m)==="0"?white:dark,center);
        }
        txt(b.over.total||"0 runs",x+736,by+41,36,155,c.ink,center);
        if(line){
            p.box(0,bottom,w,68,n===2?"#69f8df":n===1?c.A:n===4?c.B:c.panel,0);
            txt(line,w/2+42,bottom+48,43,w-166,n===2?dark:n===4?white:c.accent,center);
        }
        return p.done();
    }

    function wicketImage(w,avatar){
        const paint=portrait=>{
            const {p,c,n,txt,name,band}=card(w.theme,246,w.how==="Retired"?"RETIRED":"WICKET"+(w.over?"  •  "+w.over:""),
                [w.code,w.score].filter(Boolean).join("   "));
            const ink=band(0,68,880,178,w.side),x=n===3?27:186,face=n===3?784:89;
            if(portrait)circleImage(p,face,151,67,portrait,c.accent);
            else badge(p,c,face-62,89,124,w.code||"MW",w.side);
            name(w,x,143,423,64,ink);
            txt(w.runs+" ("+w.balls+")",x+668,149,65,219,n===3?c.accent:ink,right);
            txt("SR "+(w.rate||f.strikeRate(w.runs,w.balls)),x+668,205,36,154,ink,right);
            if(w.catchCredit)drawCatch(p,w.catchCredit,x,203,{font:label,size:36,min:27,max:493,color:ink,marker:ink});
            else name({name:w.how||"Out",isBot:w.creditBot},x,203,493,38,ink);
            return p.done();
        };
        return avatar&&!w.isBot?canvas.loadImage(avatar).then(paint,()=>paint(null)):paint(null);
    }
    function circleImage(p,x,y,r,img,ring){
        const g=p.g,s=Math.min(img.width,img.height);
        p.dot(x,y,r+4,ring,ring);
        g.save();g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.clip();
        g.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,x-r,y-r,r*2,r*2);
        g.restore();
    }
    const who=(s,uid)=>s.players[uid]||{name:"Unknown"};
    const heading=(s,k)=>(s.live&&k===s.innings.length-1?"LIVE  /  ":"")+(k?"2ND":"1ST")+" INNINGS";
    function inningsImage(s,k){
        const inn=s.innings[k],current=s.live&&k===s.innings.length-1;
        const ids=[...inn.batted,...inn.order.filter(uid=>!inn.batted.includes(uid))];
        const bars=overBars(inn),chart=bars.length?222:0,end=226+ids.length*85+chart;
        const {p,c,n,bar,txt,name,header,foot}=card(s.theme,end+68,heading(s,k),"BATTING");
        bar(s,inn.batting,68,inn.score+"/"+inn.wickets,f.overs(inn.balls));
        let y=176;
        function plot(){
            header(y,[["RUNS BY OVER",24],["●  WICKET",854]]);
            const max=Math.max(1,...bars.map(b=>b.runs)),step=826/bars.length;
            bars.forEach((v,i)=>{
                const x=27+step*(i+.5),h=88*v.runs/max;
                p.box(x-step*.36,y+183-h,step*.72,h||2,c.accent,1);
                txt(v.runs,x,y+174-h,28,step-1,c.ink,center);
                txt(v.number,x,y+213,26,step-1,c.muted,center,label);
                if(v.wickets){
                    p.dot(x,y+182,12,"#d91949",white);
                    if(v.wickets>1)txt(v.wickets,x,y+190,22,20,white,center);
                }
            });
            y+=chart;
        }
        if(chart&&n===2)plot();
        const cols=[547,668,848];
        header(y,[["BATTER",24],["RUNS",547],["BALLS",668],["SR",848]]);
        y+=50;
        ids.forEach((uid,i)=>{
            const st=inn.stats[uid],played=inn.batted.includes(uid),here=current&&(uid===inn.striker||uid===inn.nonStriker);
            if(i%2)p.box(0,y,880,85,c.panel,0);
            name(who(s,uid),24,y+38,450,42);
            const w=inn.fow?.find(v=>v.batterId===uid);
            const detail={font:label,size:31,min:24,max:454,color:c.muted,marker:c.muted};
            if(w?.bowlerId&&w.fielderId&&w.fielderId!==w.bowlerId){
                const a=who(s,w.fielderId),b=who(s,w.bowlerId);
                drawCatch(p,{fielder:a.name,bowler:b.name,fielderBot:a.isBot,bowlerBot:b.isBot,keeper:a.role==="wk"},24,y+73,detail);
            }else if(w?.bowlerId){
                const b=who(s,w.bowlerId);
                p.player(b.name,24,y+73,{...detail,isBot:b.isBot},w.fielderId?"c & b ":"b ");
            }else txt(st.dismissal||(!played?current?"Yet to bat":"Did not bat":here?"Batting":current?"Retired":"Not out"),24,y+73,31,454,c.muted,"left",label);
            if(played)[bat(st),st.balls,sr(st)].forEach((v,j)=>txt(v,cols[j],y+57,j?39:46,[96,93,152][j],j?c.ink:c.accent,right));
            y+=85;
        });
        if(chart&&n!==2)plot();
        foot(end,"RUN RATE  "+f.economy(inn.score,inn.balls),codeFor(s,inn.batting)+"   "+inn.score+"/"+inn.wickets);
        return p.done();
    }
    function bowlingImage(s,k){
        const inn=s.innings[k],ids=inn.bowlers.filter(uid=>inn.stats[uid].ballsBowled),best=leaders(inn).bowls[0];
        const wickets=inn.fow||[],end=226+Math.max(1,ids.length)*66+(best?105:0)+50+Math.max(1,Math.ceil(wickets.length/5))*83;
        const {p,c,n,bar,txt,name,header,foot}=card(s.theme,end+68,heading(s,k),"BOWLING");
        bar(s,inn.bowling,68,inn.wickets+" W",f.overs(inn.balls));
        let y=176;
        function spot(){
            p.box(0,y,880,105,c.panel,0);
            p.g.drawImage(icon("bowl"),27,y+23,57,57);
            txt("BEST FIGURES",105,y+37,28,280,c.muted);
            name(who(s,best),105,y+83,455,43);
            txt(figures(inn.stats[best]),850,y+77,65,205,c.accent,right);
            y+=105;
        }
        if(best&&n%2)spot();
        const cols=[457,568,680,850];
        header(y,[["BOWLER",24],["OV",457],["RUNS",568],["WKTS",680],["ECON",850]]);
        y+=50;
        if(!best){txt("No balls bowled yet",24,y+45,34,655);y+=66}
        ids.forEach((uid,i)=>{
            const st=inn.stats[uid];
            if(i%2)p.box(0,y,880,66,c.panel,0);
            name(who(s,uid),24,y+46,336);
            [f.overs(st.ballsBowled),st.runsConceded,st.wickets,(6*st.runsConceded/st.ballsBowled).toFixed(2)]
                .forEach((v,j)=>txt(v,cols[j],y+46,42,j===3?146:90,j===2?c.accent:c.ink,right));
            y+=66;
        });
        if(best&&!(n%2))spot();
        header(y,[["FALL OF WICKETS",24],[codeFor(s,inn.batting),850]]);
        y+=50;
        if(!wickets.length)txt("No wickets",24,y+51,35,550,c.muted);
        wickets.forEach((v,i)=>{
            const x=26+i%5*168,top=y+Math.floor(i/5)*83;
            p.box(x,top+12,4,61,c.accent,0);
            txt(v.score+"/"+(i+1),x+15,top+40,39,144);
            txt(v.over+" OV",x+15,top+72,28,144,c.muted);
        });
        foot(end,"RUN RATE  "+f.economy(inn.score,inn.balls),codeFor(s,inn.batting)+"   "+inn.score+"/"+inn.wickets);
        return p.done();
    }
    function resultImage(s,{chart=false}={}){
        const parts=s.innings.slice(0,2).map(inn=>{
            const {bats,bowls}=leaders(inn);
            return {inn,bats,bowls,count:Math.min(4,Math.max(1,bats.length,bowls.length))};
        });
        const end=68+parts.reduce((h,a)=>h+158+a.count*62,0)+(parts.length===1?66:0)+88;
        const {p,c,n,bar,txt,name,header,foot}=card(s.theme,end+(chart?300:0),s.superOver?"SUPER OVER":"MATCH SUMMARY",s.live?"LIVE":"FINAL");
        let y=68;
        function banner(){
            const fill=[null,c.A,"#69f8df",c.accent,c.B,c.panel][n];
            p.box(0,y,880,88,fill,0);
            txt(s.result||"Match in progress",475,y+60,47,763,n===3||n===2?dark:n===5?c.accent:white,center);
            y+=88;
        }
        if(n%2===0)banner();
        for(const {inn,bats,bowls,count} of parts){
            bar(s,inn.batting,y,inn.score+"/"+inn.wickets,f.overs(inn.balls));y+=108;
            header(y,[["BATTING",24],["R (B)",415],["BOWLING",580],["W–R  (OV)",856]]);y+=50;
            for(let i=0;i<count;i++){
                if(i%2)p.box(0,y,880,62,c.panel,0);
                p.box(438,y,2,62,c.muted,0);
                [bats[i],bowls[i]].forEach((uid,j)=>{
                    if(uid==null)return;
                    const v=inn.stats[uid],x=24+440*j;
                    name(who(s,uid),x,y+43,j?210:224,37);
                    const value=j?figures(v)+" ("+f.overs(v.ballsBowled)+")":bat(v)+" ("+v.balls+")";
                    txt(value,x+391,y+43,36,j?175:155,c.ink,right);
                });
                y+=62;
            }
        }
        if(parts.length===1){
            const a=parts[0].inn;
            const stand=a.solo?"WKTS "+a.wickets:"STAND "+a.partnership.runs+" ("+a.partnership.balls+")";
            [s.target?"TARGET "+s.target:"BALLS LEFT "+(6*s.overs-a.balls),"RR "+f.economy(a.score,a.balls),
                "LAST 6   "+(a.score-(a.worm.at(-7)?.s||0)),stand].forEach((v,i)=>txt(v,110+i*220,y+42,31,204,c.muted,center));
            y+=66;
        }
        if(n%2)banner();
        if(chart){
            header(y,[["TOTAL RUNS BY OVER",24],["● WICKET",850]]);
            const max=Math.max(6,...parts.map(a=>a.inn.score)),X=i=>84+i*755/(s.overs*6),Y=v=>y+243-v/max*140;
            for(let j=0;j<=3;j++){
                const v=Math.round(max*j/3);
                p.box(80,Y(v),756,1,c.muted,0);txt(v,67,Y(v)+7,24,60,c.muted,right);
            }
            for(let j=1;j<=s.overs;j++)if(j===s.overs||j%Math.ceil(s.overs/5)===0)txt(j,X(6*j),y+282,28,55,c.muted,center);
            parts.forEach(({inn},j)=>{
                const colour=n===2||n===4?c[inn.batting]:inn.batting==="A"?"#ff85a6":"#66d6ff";
                txt(codeFor(s,inn.batting)+"  "+inn.score,110+200*j,y+83,30,175,colour);
                p.g.beginPath();p.g.moveTo(X(0),Y(0));
                inn.worm.forEach((v,i)=>p.g.lineTo(X(i+1),Y(v.s)));
                p.g.strokeStyle=colour;p.g.lineWidth=4;p.g.stroke();
                inn.worm.forEach((v,i)=>{if(v.w)p.dot(X(i+1),Y(v.s),6,colour,c.bg)});
            });
        }
        return p.done();
    }
    async function potmImage(s,avatar){
        if(!s.potm)return null;
        const {id:uid,stats:st}=s.potm,player=who(s,uid),rows=[];
        if(st.balls||st.out||(!st.ballsBowled&&!st.catches&&s.innings.some(i=>i.batted.includes(uid))))
            rows.push([["RUNS",bat(st)],["BALLS",st.balls],["STRIKE RATE",sr(st)]]);
        if(st.ballsBowled)rows.push([["BOWLING",figures(st)],["OVERS",f.overs(st.ballsBowled)],["ECONOMY",(st.runsConceded*6/st.ballsBowled).toFixed(2)]]);
        if(!rows.length)rows.push([["CATCHES",st.catches||0]]);
        const {p,c,n,band,name,txt,foot}=card(s.theme,740+rows.length*162,"MID WICKET","AWARD");
        const ink=band(0,68,880,604,n===4?player.side:n===1?"A":null);
        const gold=n===4?c.accent:"#ffe398";
        txt("PLAYER OF THE MATCH",440,149,48,690,gold,center);
        let portrait;
        if(avatar&&!player.isBot)try{portrait=await canvas.loadImage(avatar)}catch{/* use trophy */}
        const cy=n===4?435:332;
        if(portrait)circleImage(p,440,cy,145,portrait,gold);
        else{
            p.dot(440,cy,139,c.header,gold);
            p.g.save();p.g.translate(440,cy);p.g.scale(1.34,1.34);trophy(p,0,0);p.g.restore();
        }
        name(player,440,n===4?247:567,794,88,n===3?gold:ink,"",center);
        txt(s.teams[player.side]+(st.catches?"   •   "+st.catches+(st.catches===1?" catch":" catches"):""),440,635,40,762,ink,center,label);
        rows.forEach((row,j)=>{
            const y=672+j*162,step=880/row.length;
            p.box(0,y,880,160,j?c.bg:c.panel,0);
            row.forEach(([k,v],i)=>{
                if(i)p.box(i*step,y+28,2,100,c.muted,0);
                txt(v,(i+.5)*step,y+86,78,step-24,i?c.ink:c.accent,center);
                txt(k,(i+.5)*step,y+132,33,step-24,c.muted,center,label);
            });
        });
        foot(672+rows.length*162,codeFor(s,"A")+"  v  "+codeFor(s,"B"),s.overs?f.plural(s.overs,"over").toUpperCase():"");
        return p.done();
    }
    return {lobbyImage,liveImage,wicketImage,inningsImage,bowlingImage,resultImage,potmImage};
}
module.exports={renderer,palette};

