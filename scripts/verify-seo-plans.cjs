// Isolated application checks. No network requests or production database writes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'), cache=new Map(), mocks=new Map();
let previewSEO=false,admin=true,error=null,rows=[],savedLead=null;
const invalidated=[];
function load(file){
  const filename=path.resolve(root,file);if(cache.has(filename))return cache.get(filename).exports;
  const module={exports:{}};cache.set(filename,module);
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const localRequire=name=>{
    if(mocks.has(name))return mocks.get(name);
    if(name.endsWith('.css'))return {};
    if(name.startsWith('.')||name.startsWith('@/')){
      const base=name.startsWith('@/')?path.resolve(root,name.slice(2)):path.resolve(path.dirname(filename),name);
      return load([base,base+'.ts',base+'.tsx'].find(p=>fs.existsSync(p)));
    }
    return require(name);
  };
  new Function('require','module','exports',code)(localRequire,module,module.exports);return module.exports;
}
class Query{
  mode='read';filters=[];
  select(){return this;}order(){return this;}eq(k,v){this.filters.push([k,v]);return this;}
  range(a,b){this.bounds=[a,b];return this;}single(){this.one=true;return this;}
  insert(row){this.mode='insert';this.row=row;return this;}
  update(row){this.mode='update';this.row=row;return this;}
  then(resolve,reject){return Promise.resolve().then(()=>{
    if(error)return{data:null,error};
    let found=rows.filter(row=>this.filters.every(([k,v])=>row[k]===v));
    if(this.mode==='insert'){
      if(rows.some(row=>row.id===this.row.id||row.slug===this.row.slug))return{data:null,error:{code:'23505'}};
      rows.push({...this.row});found=[rows.at(-1)];
    }
    if(this.mode==='update'){
      if(rows.some(row=>row.slug===this.row.slug&&row.id!==this.row.id))return{data:null,error:{code:'23505'}};
      found.forEach(row=>Object.assign(row,this.row));
    }
    if(this.bounds)found=found.slice(this.bounds[0],this.bounds[1]+1);
    if(this.one&&found.length!==1)return{data:null,error:{code:'PGRST116'}};
    return{data:this.one?found[0]:found,error:null};
  }).then(resolve,reject);}
}
const client={from:()=>new Query()};
mocks.set('server-only',{});
mocks.set('@supabase/supabase-js',{createClient:()=>client});
mocks.set('next/cache',{unstable_noStore(){},revalidatePath:p=>invalidated.push(p)});
mocks.set('./admin-auth',{getAdminProfile:async()=>admin?{}:null,createAdminSessionClient:()=>client});
mocks.set('./project-db',{PUBLIC_PROJECTS_CACHE_TAG:'projects'});
process.env.NEXT_PUBLIC_SUPABASE_URL='https://test.invalid';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='test';
const planData=load('lib/seo-plans.ts'),seoDb=load('lib/seo-plan-db.ts');
const legacy=load('lib/sample-data.ts').initialPlans;
const legacySnapshot=structuredClone(legacy);
const db={...seoDb,savePlan:seoDb.saveSEOPlan,getPlanById:seoDb.getSEOPlanById,
  async saveLeadWithJob(lead){savedLead=lead;return{lead:{id:'lead-test'},job:null,created:true};}};
mocks.set('./db',{db});
const actions=load('lib/actions.ts');
mocks.set('@/lib/actions',actions);
mocks.set('react',{...React,useState:initial=>React.useState(previewSEO&&initial==='website'?'seo':initial)});
mocks.set('next/link',{__esModule:true,default:({children,href,...props})=>React.createElement('a',{href,...props},children)});
mocks.set('next/navigation',{useSearchParams:()=>new URLSearchParams('plan=seo-growth&service=seo'),useRouter:()=>({refresh(){}})});
const p=planData.initialSEOPlan;
let passed=0;
async function test(name,fn){await fn();passed++;console.log('PASS '+name);}
(async()=>{
  await test('SEO definition is quote-only and all existing bundled plans are unchanged',()=>{
    assert.equal(planData.validateSEOPlan(p),null);assert.equal(p.inclusions.length,10);
    assert.equal(p.monthlyAmount,null);assert.equal(p.oneTimeAmount,null);assert.equal(p.pricingMode,'recurring');assert.equal(p.isEnquiryBased,true);
    assert.equal(fs.readFileSync(path.join(root,'lib/sample-data.ts'),'utf8'),execFileSync('git',['show','HEAD:lib/sample-data.ts'],{cwd:root,encoding:'utf8'}));
  });
  await test('missing migration permits fallback reads but never successful writes',async()=>{
    error={code:'22P02'};assert.deepEqual(await seoDb.getSEOPlans(),[p]);
    const result=await actions.savePlanAction(p,true);assert.equal(result.success,false);assert.ok(result.error.includes('migration'));
    error=null;
  });
  await test('unauthorized administrators and invalid SEO pricing are rejected',async()=>{
    admin=false;assert.equal((await actions.savePlanAction(p,true)).success,false);assert.equal(rows.length,0);admin=true;
    for(const change of [{monthlyAmount:100},{pricingMode:'fixed'},{slug:'Invalid Slug'},{inclusions:[]},{status:'invalid'}])assert.equal((await actions.savePlanAction({...p,...change},true)).success,false);
  });
  await test('create persists a returned SEO row and invalidates pricing/contact caches',async()=>{
    assert.equal((await actions.savePlanAction(p,true)).success,true);
    assert.deepEqual(JSON.parse(JSON.stringify(await seoDb.getSEOPlanById(p.id))),JSON.parse(JSON.stringify(p)));
    for(const route of ['/','/plans','/contact','/admin/plans'])assert.ok(invalidated.includes(route));
  });
  await test('duplicate creation never overwrites records, edits persist, and unpublishing hides the plan',async()=>{
    assert.equal((await actions.savePlanAction({...p,title:'Duplicate'},true)).success,false);
    assert.equal((await seoDb.getSEOPlanById(p.id)).title,p.title);
    const draft={...p,status:'draft',subtitle:'Updated SEO description'};
    assert.equal((await actions.savePlanAction(draft)).success,true);
    assert.deepEqual(await seoDb.getSEOPlans(),[]);assert.equal((await seoDb.getSEOPlans(true))[0].subtitle,draft.subtitle);
    assert.equal(await seoDb.getSEOPlanById(p.id),null);
    assert.equal((await actions.savePlanAction(p)).success,true);
  });
  await test('SEO editing cannot overwrite another category and database failures cannot show success',async()=>{
    rows.push({id:'other-plan',slug:'other',category:'website',title:'Original'});
    assert.equal((await actions.savePlanAction({...p,id:'other-plan',slug:'other'})).success,false);
    assert.equal(rows.find(row=>row.id==='other-plan').title,'Original');
    for(const code of ['42501','NETWORK']){error={code};assert.equal((await actions.savePlanAction(p)).success,false);}error=null;
  });
  await test('both existing pricing card implementations render SEO features, quote CTA and service link',()=>{
    const Tabs=load('components/PlanTabs.tsx').default,Preview=load('components/PlansPreview.tsx').default;
    const tabs=renderToStaticMarkup(React.createElement(Tabs,{plans:[...legacy,p,{...p,id:'draft',slug:'draft',title:'Do not display',status:'draft'}],initialCategory:'seo'}));
    assert.ok(tabs.includes('SEO Growth Plan'));assert.ok(tabs.includes('Contact for a Quote'));assert.ok(tabs.includes('Get a Quote'));assert.ok(tabs.includes('service=seo'));assert.ok(!tabs.includes('Do not display'));
    for(const feature of p.inclusions)assert.ok(tabs.includes(feature.replace(/&/g,'&amp;')));
    previewSEO=true;const preview=renderToStaticMarkup(React.createElement(Preview,{plans:[...legacy,p]}));previewSEO=false;
    assert.ok(preview.includes('SEO Growth Plan'));assert.ok(preview.includes('Contact for a Quote'));assert.ok(preview.includes('Get a Quote'));assert.ok(preview.includes('service=seo'));
  });
  await test('contact form carries the SEO service and saved plan ID without changing other form fields',()=>{
    const Form=load('components/ContactForm.tsx').default;
    const html=renderToStaticMarkup(React.createElement(Form,{plans:[p]}));
    assert.ok(html.includes('name="serviceInterest" value="seo"'));assert.ok(html.includes('name="selectedPlanId" value="plan-seo-growth"'));
  });
  await test('SEO enquiry validates and saves the requested service and plan snapshot',async()=>{
    const form=new FormData();for(const [key,value]of Object.entries({name:'SEO Customer',email:'seo@example.com',projectBrief:'Please audit our existing website.',serviceInterest:'seo',selectedPlanId:p.id,submissionKey:'seo-test'}))form.set(key,value);
    const result=await actions.submitEnquiry(null,form);assert.equal(result.success,true);assert.equal(savedLead.serviceInterest,'seo');assert.equal(savedLead.planSnapshot.title,p.title);assert.equal(savedLead.selectedPlanId,p.id);
  });
  await test('unified catalogue adds SEO without replacing legacy plans, and admin forms expose SEO management',async()=>{
    const actualDb=load('lib/db.ts').db;
    const catalogue=await actualDb.getPlans();
    assert.deepEqual(catalogue.filter(plan=>plan.category!=='seo'),legacy.filter(plan=>plan.status==='published').sort((a,b)=>a.displayOrder-b.displayOrder));
    assert.equal(catalogue.filter(plan=>plan.category==='seo').length,1);
    assert.equal((await actualDb.getPlanById(p.slug)).id,p.id);
    const Editor=load('components/admin/SEOPlanEditor.tsx').default;
    const existing=renderToStaticMarkup(React.createElement(Editor,{plan:p}));
    const create=renderToStaticMarkup(React.createElement(Editor));
    assert.ok(existing.includes('Edit SEO Plan'));assert.ok(create.includes('Create SEO Plan'));
    assert.ok(existing.includes('Draft / Unpublished'));assert.ok(existing.includes('Published'));
  });
  await test('legacy plan data is preserved and migrations are separate, guarded and non-overwriting',()=>{
    assert.deepEqual(legacy,legacySnapshot);
    const enumSQL=fs.readFileSync(path.join(root,'supabase/migrations/20261207000100_seo_plan_category.sql'),'utf8');
    const dataSQL=fs.readFileSync(path.join(root,'supabase/migrations/20261207000200_seo_growth_plan.sql'),'utf8');
    assert.match(enumSQL,/ADD VALUE IF NOT EXISTS 'seo'/);assert.match(dataSQL,/ON CONFLICT DO NOTHING/);assert.ok(!/UPDATE\s+public\.plans|DELETE\s+FROM\s+public\.plans|DROP\s+TABLE/i.test(dataSQL));
    assert.ok(dataSQL.includes("'website','social','both','help_me_decide','seo'"));
  });
  console.log(`\n${passed} isolated SEO plan checks passed. Live migrations, RLS and persistence are not verified.`);
})().catch(err=>{console.error(err);process.exitCode=1;});
