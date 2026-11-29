

const $=id=>document.getElementById(id);
let role=null, username=null, pageStack=[], sIndex=0, sAnswers=[], qIndex=0, qAnswers=[], qScore=0, qLocked=false;
const pages=["entry","home","survey","quiz","login","dashboard","surveyAdmin","quizAdmin","results","chat","media"];
function show(id){pages.forEach(p=>$(p)?.classList.add("hidden"));$(id)?.classList.remove("hidden");window.scrollTo(0,0)}
function msg(id,t){$(id).textContent=t||""}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}
async function api(url,opts={}){const r=await fetch(url,{credentials:"same-origin",...opts,headers:opts.body instanceof FormData?{}:{"Content-Type":"application/json",...(opts.headers||{})}});let d={};try{d=await r.json()}catch{}if(!r.ok)throw Error(d.error||"Request failed");return d}
$("entryForm").onsubmit=async e=>{e.preventDefault();try{await api("/api/entry",{method:"POST",body:JSON.stringify({password:$("entryPass").value})});show("home")}catch(err){msg("entryMsg",err.message)}};
$("menuBtn").onclick=()=>{if(role){show("dashboard")}else show("login")};
$("loginForm").onsubmit=async e=>{e.preventDefault();try{let d=await api("/api/login",{method:"POST",body:JSON.stringify({username:$("loginUser").value,password:$("loginPass").value})});role=d.role;username=d.username;$("dashTitle").textContent=role==="admin"?"Admin private dashboard":"2nd Admin private space";$("resultsTile").classList.toggle("hidden",role!=="admin");show("dashboard")}catch(err){msg("loginMsg",err.message)}};
$("logout").onclick=async()=>{await api("/api/logout",{method:"POST"});role=null;show("home")};
document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>{let p=b.dataset.page;if(p==="survey")startSurvey();else if(p==="quiz")startQuiz();else if(p==="surveyAdmin")loadSurvey();else if(p==="quizAdmin")loadQuizAdmin();else if(p==="chat")loadChat();else if(p==="media")loadMedia();});
document.querySelectorAll("[data-back]").forEach(b=>b.onclick=()=>show(b.dataset.back));
$("resultsTile").onclick = async () => {
  if (role !== "admin") return;

  try {
    const d = await api("/api/results");

    let html = `
      <h2>❣️ Survey Results</h2>
      <p>Total submissions: ${d.surveys.length}</p>
    `;

    if (d.surveys.length === 0) {
      html += `<p>No survey responses yet.</p>`;
    }

    d.surveys.forEach((s, index) => {
      html += `
        <div class="result-card">
          <h3>Survey #${index + 1}</h3>
          <p>Date: ${escapeHTML(new Date(s.created_at).toLocaleString())}</p>
          ${s.answers.map((a, i) =>
            `<p>Stage ${i + 1}: <b>${escapeHTML(a)}</b></p>`
          ).join("")}
        </div>
      `;
    });

    html += `
      <hr>
      <h2>❣️ Quiz Results</h2>
      <p>Total submissions: ${d.quizzes.length}</p>
    `;

    if (d.quizzes.length === 0) {
      html += `<p>No quiz responses yet.</p>`;
    }

    d.quizzes.forEach((q, index) => {
      html += `
        <div class="result-card">
          <h3>Quiz #${index + 1}</h3>
          <p>Date: ${escapeHTML(new Date(q.created_at).toLocaleString())}</p>
          <h3>Score: ${q.correct_count}/29</h3>
          <h3>Percentage: ${q.percentage}%</h3>

          ${q.answers.map((a, i) => `
            <p>
              <b>${i + 1}. ${escapeHTML(a.question)}</b><br>
              Visitor chose:
              ${escapeHTML(a.options[a.selected])}<br>
              Correct answer:
              ${a.correct.map(x =>
                escapeHTML(a.options[x])
              ).join(" / ")}
            </p>
            <hr>
          `).join("")}
        </div>
      `;
    });

    $("allResults").innerHTML = html;
    show("results");

  } catch (e) {
    alert(e.message);
  }
};
function startSurvey(){sIndex=0;sAnswers=[];show("survey");renderSurvey()}
function renderSurvey(){ $("surveyProgress").textContent=`Stage ${sIndex+1} / 29`; $("surveyText").textContent=window.SURVEY_DATA[sIndex];$("surveyFeedback").textContent="";$("surveyHome").classList.add("hidden");}
document.querySelectorAll("[data-survey]").forEach(b=>b.onclick=async()=>{sAnswers[sIndex]=b.dataset.survey;if(sIndex<28){sIndex++;renderSurvey()}else{try{await api("/api/survey",{method:"POST",body:JSON.stringify({answers:sAnswers})});$("surveyText").textContent="Thank you for completing the survey ❣️";$("surveyProgress").textContent="Completed · 29 / 29";document.querySelector(".answers.three").classList.add("hidden");$("surveyHome").classList.remove("hidden")}catch(e){msg("surveyFeedback",e.message)}}});
$("surveyHome").onclick=()=>{document.querySelector(".answers.three").classList.remove("hidden");show("home")};
function startQuiz(){qIndex=0;qAnswers=[];qScore=0;qLocked=false;$("quizResult").classList.add("hidden");$("quizHome").classList.add("hidden");show("quiz");renderQuiz()}
function renderQuiz(){let q=window.QUIZ_DATA[qIndex];$("quizProgress").textContent=`Question ${qIndex+1} / 29`; $("quizText").textContent=q[0];$("quizFeedback").textContent="";$("quizOptions").innerHTML="";qLocked=false;q[1].forEach((op,i)=>{let b=document.createElement("button");b.textContent=String.fromCharCode(97+i)+") "+op;b.onclick=()=>chooseAnswer(i,b);$("quizOptions").append(b)})}
function chooseAnswer(i,btn){if(qLocked)return;qLocked=true;let q=window.QUIZ_DATA[qIndex],right=q[2];qAnswers[qIndex]={selected:i,question:q[0],options:q[1],correct:right};let correct=right.includes(i);if(correct)qScore++;[...$("quizOptions").children].forEach((b,j)=>{b.disabled=true;if(right.includes(j))b.classList.add("correct");else if(j===i)b.classList.add("wrong")});$("quizFeedback").textContent=correct?"Correct! ❣️":"Not quite — correct answer: "+right.map(x=>String.fromCharCode(97+x)+") "+q[1][x]).join(" / ");setTimeout(async()=>{if(qIndex<28){qIndex++;renderQuiz()}else{let pct=Math.round(qScore/29*100);try{await api("/api/quiz",{method:"POST",body:JSON.stringify({answers:qAnswers,correctCount:qScore})})}catch(e){msg("quizFeedback",e.message)}$("quizProgress").textContent="Completed · 29 / 29";$("quizOptions").innerHTML="";$("quizText").textContent="Your quiz result ❣️";$("quizResult").classList.remove("hidden");$("heartFill").style.clipPath=`inset(${100-pct}% 0 0 0)`;$("quizPercent").textContent=pct+"%";$("quizCount").textContent=`${qScore}/29 questions correct`;$("quizHome").classList.remove("hidden")}},1100)}
$("quizHome").onclick=()=>show("home");
async function loadSurvey(){if(role!=="admin")return;let d=await api("/api/results");$("surveyResults").innerHTML=d.surveys.map((s,n)=>`<div class="result-card"><b>Survey #${s.id} · ${new Date(s.created_at).toLocaleString()}</b><br>${s.answers.map((a,i)=>`${i+1}. ${a}`).join("<br>")}</div>`).join("")||"No survey responses yet.";show("surveyAdmin")}
async function loadQuizAdmin(){if(role!=="admin")return;let d=await api("/api/results");$("quizResultsAdmin").innerHTML=d.quizzes.map(q=>`<div class="result-card"><b>Quiz #${q.id} · ${q.percentage}% (${q.correct_count}/29)</b><br>${q.answers.map((a,i)=>`${i+1}. ${a.question}<br>Visitor chose: ${String.fromCharCode(97+a.selected)}) ${a.options[a.selected]}<br>Correct answer: ${a.correct.map(x=>String.fromCharCode(97+x)+') '+a.options[x]).join(' / ')}`).join("<br>")}</div>`).join("")||"No quiz submissions yet.";show("quizAdmin")}
async function loadChat(){let d=await api("/api/chat");$("chatLog").innerHTML="";d.forEach(addBubble);show("chat");$("chatLog").scrollTop=$("chatLog").scrollHeight}
function addBubble(m){let div=document.createElement("div");div.className="bubble "+m.role;div.textContent=m.body;$("chatLog").append(div)}
$("chatForm").onsubmit=async e=>{e.preventDefault();try{let m=await api("/api/chat",{method:"POST",body:JSON.stringify({body:$("chatInput").value})});$("chatInput").value="";addBubble(m);$("chatLog").scrollTop=$("chatLog").scrollHeight}catch(e){alert(e.message)}};
async function loadMedia(){let d=await api("/api/media");$("mediaGrid").innerHTML="";d.forEach(m=>{let el=document.createElement(m.kind==="video"?"video":"img");el.src=m.url;if(m.kind==="video")el.controls=true;$("mediaGrid").append(el)});show("media")}
$("mediaForm").onsubmit=async e=>{e.preventDefault();let fd=new FormData();fd.append("file",$("mediaFile").files[0]);try{await api("/api/media",{method:"POST",body:fd});$("mediaFile").value="";msg("mediaMsg","Added to private memories ❣️");loadMedia()}catch(e){msg("mediaMsg",e.message)}};
(async()=>{try{let d=await api("/api/me");if(d.entered)show("home")}catch{}})();
