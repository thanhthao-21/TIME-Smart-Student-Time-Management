const URL_API = {
  register: "/api/auth/register", login: "/api/auth/login", logout: "/api/auth/logout",
  dashboard: "/api/dashboard", schedules: "/api/schedules", timetable: "/api/timetable",
  timetableValidate: "/api/timetable/validate", timetableImport: "/api/timetable/import",
  jobRequirements: "/api/job-requirements", suggestions: "/api/suggestions",
  suggestionsGenerate: "/api/suggestions/generate",
  suggestionAddToSchedule: (id) => `/api/suggestions/${id}/add-to-schedule`,
  timetableExportExcel: "/api/timetable/export/excel",
  timetableExportPdf: "/api/timetable/export/pdf",
  profile: "/api/profile", password: "/api/profile/password"
};
class ApiError extends Error { constructor(status, message, errors) { super(message); this.status = status; this.errors = errors || []; } }
function buildQuery(params) {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([k,v]) => { if (v !== "" && v !== null && v !== undefined) q.append(k,v); });
  const s=q.toString(); return s ? "?"+s : "";
}
async function request(method,url,body,isForm) {
  const opt={method,credentials:"same-origin",headers:{"Accept":"application/json"}};
  if(body!==undefined){ if(isForm) opt.body=body; else {opt.headers["Content-Type"]="application/json";opt.body=JSON.stringify(body);} }
  let res; try{res=await fetch(url,opt);}catch(e){throw new ApiError(0,"Không kết nối được máy chủ.");}
  let json=null; try{json=await res.json();}catch(e){}
  if(res.status===401 && location.pathname!=="/login"){location.href="/login";throw new ApiError(401,"Chưa đăng nhập.");}
  if(!res.ok) throw new ApiError(res.status,(json&&json.message)||"Có lỗi xảy ra.",json&&json.errors);
  return json?json.data:null;
}
const API={get:(url,params)=>request("GET",url+buildQuery(params)),post:(url,body)=>request("POST",url,body===undefined?{}:body),put:(url,body)=>request("PUT",url,body),del:url=>request("DELETE",url),upload:(url,fd)=>request("POST",url,fd,true)};
