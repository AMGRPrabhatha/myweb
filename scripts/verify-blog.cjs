// Isolated workflow tests: no network, live credentials, or production writes.
// Supabase and Next request/cache boundaries are mocked; application code is real.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '..');
const modules = new Map();
const mocks = new Map();
function load(relative) {
  const filename = path.resolve(root, relative);
  if (modules.has(filename)) return modules.get(filename).exports;
  const mod = { exports: {} };
  modules.set(filename, mod);
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const localRequire = name => {
    if (mocks.has(name)) return mocks.get(name);
    if (name.endsWith('.css')) return {};
    if (name.startsWith('.') || name.startsWith('@/')) {
      const base = name.startsWith('@/') ? path.resolve(root, name.slice(2)) : path.resolve(path.dirname(filename), name);
      const file = [base, base+'.ts', base+'.tsx'].find(f => fs.existsSync(f) && fs.statSync(f).isFile());
      return load(file);
    }
    return require(name);
  };
  new Function('require', 'module', 'exports', compiled)(localRequire, mod, mod.exports);
  return mod.exports;
}
let admin = { user: { id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa' } };
let forcedError = null;
let rows = [];
const objects = new Map();
const signedPaths = new Map();
const invalidated = [];
class Query {
  constructor() { this.filters=[]; this.mode='read'; }
  select() { return this; }
  order() { return this; }
  eq(key,value) { this.filters.push([key,value]); return this; }
  insert(row) { this.mode='insert'; this.row=row; return this; }
  update(row) { this.mode='update'; this.row=row; return this; }
  delete() { this.mode='delete'; return this; }
  range(start,end) { this.bounds=[start,end]; return this; }
  single() { this.one=true; return this; }
  maybeSingle() { this.maybe=true; return this; }
  then(resolve,reject) {
    return Promise.resolve().then(() => {
      if (forcedError) return { data:null, error:forcedError };
      let found=rows.filter(row => this.filters.every(([k,v]) => row[k]===v));
      if (this.mode==='insert') {
        if (rows.some(row => row.id===this.row.id || row.slug===this.row.slug)) return {data:null,error:{code:'23505'}};
        rows.unshift({...this.row}); found=[rows[0]];
      }
      if (this.mode==='update') {
        if (rows.some(row => row.slug===this.row.slug && row.id!==this.row.id)) return {data:null,error:{code:'23505'}};
        found.forEach(row => Object.assign(row,this.row));
      }
      if (this.mode==='delete') rows=rows.filter(row => !found.includes(row));
      if (this.bounds) found=found.slice(this.bounds[0],this.bounds[1]+1);
      if (this.one && found.length!==1) return {data:null,error:{code:'PGRST116'}};
      return { data:this.one||this.maybe?found[0]||null:found, error:null };
    }).then(resolve,reject);
  }
}
const storage = {
  async createSignedUploadUrl(p) { const url='https://storage.test/'+p; signedPaths.set(url,p); return {data:{signedUrl:url}}; },
  async download(p) { return {data:objects.get(p),error:objects.has(p)?null:new Error('missing')}; },
  async upload(p,bytes,opts) { objects.set(p,new Blob([bytes],{type:opts.contentType})); return {error:null}; },
  async remove(paths) { paths.forEach(p=>objects.delete(p)); return {error:null}; },
  getPublicUrl(p) { return {data:{publicUrl:'https://storage.test/public/blog-images/'+p}}; },
};
const client = {from:()=>new Query(),storage:{from:()=>storage}};
mocks.set('server-only',{});
mocks.set('next/cache',{unstable_noStore(){},revalidatePath:p=>invalidated.push(p)});
mocks.set('@supabase/supabase-js',{createClient:()=>client});
mocks.set('./admin-auth',{getAdminProfile:async()=>admin,createAdminSessionClient:()=>client});
mocks.set('@/lib/admin-auth',mocks.get('./admin-auth'));
mocks.set('./project-db',{PUBLIC_PROJECTS_CACHE_TAG:'projects'});
process.env.NEXT_PUBLIC_SUPABASE_URL='https://storage.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='test-only';
const blogDb=load('lib/blog-db.ts');
const dbAdapter = { ...blogDb, getProjects: async()=>[], getAllPlans: async()=>[], getPlans: async()=>[] };
mocks.set('./db',{db:dbAdapter});
mocks.set('@/lib/db',{db:dbAdapter});
const actions=load('lib/actions.ts');
const {POST}=load('app/api/upload-blog-image/route.ts');
const {validateBlogPost,splitBlogContent,safeBlogLink,formatBlogSelection}=load('lib/blog-content.ts');
const image=load('lib/blog-image.ts');
const BlogBody=load('components/BlogBody.tsx').default;
let passed=0;
async function test(name,fn) { await fn(); passed++; console.log('PASS '+name); }
function request(body,origin='https://design.test') {
  return new Request('https://design.test/api/upload-blog-image',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
}
const post={id:'blog-test',slug:'website-cost-sri-lanka-2026',title:'How Much Does a Website Cost in Sri Lanka? A 2026 Business Guide',excerpt:'Test summary',content:['## Website costs\nA paragraph.','Another paragraph.'],category:'Web Development',categorySlug:'web-development',readTime:'3 min read',publishedAt:'Nov 30, 2026',coverImage:'https://storage.test/cover.png',author:{name:'Admin',role:'Editor',avatar:'/images/avatar.png'},tags:['Web']};
(async()=>{
  await test('unauthorized publishing and upload are rejected',async()=>{
    const saved=admin; admin=null;
    assert.equal((await actions.saveBlogPostAction(post,true)).success,false);
    assert.equal((await POST(request({phase:'prepare',type:'image/png',size:100}))).status,401);
    assert.equal(rows.length,0); admin=saved;
  });
  await test('cross-origin upload is rejected',async()=>assert.equal((await POST(request({},'https://evil.test'))).status,403));
  await test('empty body, invalid slug, and unsafe image URLs fail validation',async()=>{
    for (const change of [{content:[]},{slug:'Bad Slug'},{coverImage:'javascript:alert(1)'},{coverImage:'//evil.test/a'},{excerpt:''},{author:null}]) assert.ok(validateBlogPost({...post,...change}));
    assert.equal(validateBlogPost(post),null);
  });
  await test('create/publish retrieves the actual saved article and invalidates listings',async()=>{
    const result=await actions.saveBlogPostAction(post,true);
    assert.equal(result.success,true); assert.deepEqual(await blogDb.getBlogPostBySlug(post.slug),post);
    assert.deepEqual((await blogDb.getAllBlogPosts()).map(p=>p.id),[post.id]);
    assert.ok(invalidated.includes('/admin/blog')); assert.ok(invalidated.includes('/blog'));
  });
  await test('duplicate insert fails without overwriting and edit preserves article identity',async()=>{
    assert.equal((await actions.saveBlogPostAction({...post,title:'Must not overwrite'},true)).success,false);
    assert.equal((await blogDb.getBlogPostById(post.id)).title,post.title);
    const edited={...post,slug:'edited-cost-guide',coverImage:'https://storage.test/new.png',content:['## Updated','Updated text']};
    assert.equal((await actions.saveBlogPostAction(edited,false)).success,true);
    assert.deepEqual(await blogDb.getBlogPostById(post.id),edited);
    assert.equal(await blogDb.getBlogPostBySlug(post.slug),null);
    assert.ok(invalidated.includes('/blog/'+post.slug));
  });
  await test('RLS, missing migration, network, and missing edit row never report success',async()=>{
    const originalConsole=console.error; console.error=()=>{};
    try {
      for(const code of ['42501','PGRST205','42P01','NETWORK']) {
        forcedError={code}; const result=await actions.saveBlogPostAction(post,true);
        assert.equal(result.success,false); assert.ok(result.error);
      }
      forcedError=null;
      assert.equal((await actions.saveBlogPostAction({...post,id:'missing'},false)).success,false);
    } finally {forcedError=null; console.error=originalConsole;}
  });
  await test('admin and public page code render a newly saved article',async()=>{
    const leaf=({children})=>React.createElement('div',null,children);
    mocks.set('next/link',{__esModule:true,default:({children,href})=>React.createElement('a',{href},children)});
    mocks.set('next/image',{__esModule:true,default:({src,alt})=>React.createElement('img',{src,alt})});
    mocks.set('@/components/ContentHero',{__esModule:true,default:leaf});
    mocks.set('@/components/HeroTicker',{__esModule:true,default:leaf});
    mocks.set('@/components/BlogFeatureCarousel',{__esModule:true,default:leaf});
    const AdminPage=load('app/(admin-protected)/admin/blog/page.tsx').default;
    const PublicPage=load('app/(marketing)/blog/page.tsx').default;
    assert.ok(renderToStaticMarkup(await AdminPage()).includes(post.title));
    assert.ok(renderToStaticMarkup(await PublicPage()).includes(post.title));
  });
  await test('missing table keeps homepage, blog list, detail, and admin available read-only',async()=>{
    const original=load('lib/sample-data.ts').initialBlogPosts;
    const titleMarkup=original[0].title.replace(/&/g,'&amp;');
    const HomeSource=fs.readFileSync(path.join(root,'app/(marketing)/page.tsx'),'utf8');
    const leaf=()=>React.createElement('div',null,'Unrelated homepage section');
    for (const match of HomeSource.matchAll(/from '(@\/components\/[^']+)'/g)) mocks.set(match[1],{__esModule:true,default:leaf});
    mocks.set('@/components/BlogFeatureCarousel',{__esModule:true,default:({posts})=>React.createElement('div',null,posts.map(p=>p.title).join(' | '))});
    const HomePage=load('app/(marketing)/page.tsx').default;
    const PublicPage=load('app/(marketing)/blog/page.tsx').default;
    const AdminPage=load('app/(admin-protected)/admin/blog/page.tsx').default;
    const Detail=load('app/(marketing)/blog/[slug]/page.tsx');
    try {
      for(const code of ['PGRST205','42P01']) {
        forcedError={code};
        const listing=await blogDb.getBlogListing();
        assert.equal(listing.source,'bundled');
        assert.deepEqual(listing.posts,original);
        listing.posts[0].title='Caller mutation';
        assert.equal((await blogDb.getAllBlogPosts())[0].title,original[0].title);
        assert.ok(renderToStaticMarkup(await HomePage()).includes(titleMarkup));
        assert.ok(renderToStaticMarkup(await PublicPage()).includes(titleMarkup));
        const adminMarkup=renderToStaticMarkup(await AdminPage());
        assert.ok(adminMarkup.includes('bundled read-only copies'));
        assert.ok(adminMarkup.includes(titleMarkup));
        const detailMarkup=renderToStaticMarkup(await Detail.default({params:{slug:original[0].slug}}));
        assert.ok(detailMarkup.includes(original[0].content[0]));
        assert.ok((await Detail.generateMetadata({params:{slug:original[0].slug}})).title);
        assert.deepEqual(await blogDb.getBlogPostById(original[0].id),original[0]);
        assert.equal(await blogDb.getBlogPostBySlug('not-a-bundled-article'),null);
        assert.equal((await actions.saveBlogPostAction({...original[0],title:'Must not save'},false)).success,false);
      }
    } finally {forcedError=null;}
  });
  await test('empty database and deleted records never resurrect bundled articles',async()=>{
    const before=rows;
    try {
      rows=[];
      assert.deepEqual(await blogDb.getBlogListing(),{posts:[],source:'database'});
      assert.equal(await blogDb.getBlogPostById('blog-1'),null);
      assert.equal(await blogDb.getBlogPostBySlug(load('lib/sample-data.ts').initialBlogPosts[0].slug),null);
    } finally {rows=before;}
  });
  await test('permission, network, and schema errors remain visible rather than showing stale fallback data',async()=>{
    try {
      for(const code of ['42501','NETWORK','PGRST204']) {
        forcedError={code};
        await assert.rejects(()=>blogDb.getAllBlogPosts());
        await assert.rejects(()=>blogDb.getBlogPostBySlug('anything'));
        await assert.rejects(()=>blogDb.getBlogPostById('anything'));
      }
    } finally {forcedError=null;}
  });
  await test('pagination retrieves more than the first Supabase page',async()=>{
    const before=rows; rows=Array.from({length:1001},(_,i)=>({...before[0],id:'page-'+i}));
    assert.equal((await blogDb.getAllBlogPosts()).length,1001); rows=before;
  });
  await test('headings and paragraphs render consistently and HTML stays escaped',()=>{
    const blocks=splitBlogContent(['Legacy paragraph','## Heading\nText\n\n### Subheading\n<script>alert(1)</script>']);
    assert.deepEqual(blocks.map(b=>b.kind),['paragraph','heading','paragraph','heading','paragraph']);
    const markup=renderToStaticMarkup(React.createElement(BlogBody,{content:['Legacy paragraph','## Heading\nText','<script>alert(1)</script>']}));
    assert.match(markup,/<h2[^>]*>Heading<\/h2>/); assert.ok(markup.includes('&lt;script&gt;')); assert.ok(!markup.includes('<script>'));
  });
  await test('article renderer uses semantic headings, emphasis, lists, quotes, and safe links',()=>{
    const content = ['## Section\n\nParagraph with **bold** and *italic* and [our services](/services).\n\n### Detail\n\n- First bullet\n- Second bullet\n\n3. Third step\n4. Fourth step\n\n> Useful advice\n> Continued quotation'];
    const before=JSON.stringify(content);
    const markup=renderToStaticMarkup(React.createElement(BlogBody,{content}));
    for(const pattern of [/<h2[^>]*>Section<\/h2>/, /<h3[^>]*>Detail<\/h3>/, /<strong>bold<\/strong>/, /<em>italic<\/em>/, /<ul><li>First bullet<\/li>/, /<ol start="3"><li>Third step<\/li>/, /<blockquote><p>Useful advice/, /<a href="\/services">our services<\/a>/]) assert.match(markup,pattern);
    assert.ok(!markup.includes('<h1'));assert.equal(JSON.stringify(content),before);
  });
  await test('plain legacy paragraphs and solitary numbered titles stay intact without heuristic headings',()=>{
    const content=['1. Review Their Portfolio','This is a complete paragraph.','2026. This is an ordinary numbered sentence.','Legacy API field foo_bar and a line\nbreak.'];
    const blocks=splitBlogContent(content);
    assert.ok(blocks.every(block=>block.kind==='paragraph'));
    assert.deepEqual(blocks.map(block=>block.text),content);
    const markup=renderToStaticMarkup(React.createElement(BlogBody,{content}));
    assert.ok(!markup.includes('<h2'));assert.ok(markup.includes('foo_bar'));
    assert.deepEqual(splitBlogContent(['### First heading','###### Deep heading']).map(b=>b.level),[2,3]);
  });
  await test('unsafe links and HTML never become executable markup',()=>{
    for(const href of ['javascript:alert(1)','JaVaScRiPt:evil','data:text/html,evil','vbscript:evil','//evil.example','/\\evil.example','java\nscript:evil','https://user:pass@example.com']) assert.equal(safeBlogLink(href),false,href);
    for(const href of ['https://example.com/path','http://example.com','/contact?service=seo','#article-section-1','mailto:hello@example.com']) assert.equal(safeBlogLink(href),true,href);
    const markup=renderToStaticMarkup(React.createElement(BlogBody,{content:['[bad](javascript:evil) [data](data:text/html,evil) <img src=x onerror=alert(1)> **<script>alert(1)</script>**']}));
    assert.ok(!markup.includes('<a'));assert.ok(!markup.includes('<script>'));assert.ok(!markup.includes('<img'));assert.ok(markup.includes('&lt;img'));
    const malformed='['.repeat(12000)+'*'.repeat(12000);
    assert.doesNotThrow(()=>renderToStaticMarkup(React.createElement(BlogBody,{content:[malformed]})));
  });
  await test('formatting controls change selected text only and use explicit heading markers',()=>{
    const heading=formatBlogSelection('Before\nSection title\nAfter',9,13,'h2');
    assert.equal(heading.value,'Before\n## Section title\nAfter');
    assert.equal(formatBlogSelection('## Section title',0,16,'paragraph').value,'Section title');
    assert.equal(formatBlogSelection('Keep words here',5,10,'bold').value,'Keep **words** here');
    assert.equal(formatBlogSelection('First\nSecond',0,12,'numbers').value,'1. First\n2. Second');
    assert.equal(formatBlogSelection('Title',0,5,'link').value,'[Title](https://example.com)');
  });
  await test('unsupported MIME types, empty images, and over-5-MB uploads are rejected',async()=>{
    for (const data of [{type:'constructor',size:100},{type:'image/svg+xml',size:100},{type:'image/png',size:0},{type:'image/png',size:5*1024*1024+1}]) assert.equal((await POST(request({phase:'prepare',...data}))).status,400);
    assert.equal((await POST(request({phase:'prepare',type:'image/png',size:5*1024*1024}))).status,200);
    assert.equal(image.validBlogImageSignature(Uint8Array.from([255,216,255]),'image/jpeg'),true);
    assert.equal(image.validBlogImageSignature(new TextEncoder().encode('RIFFxxxxWEBP'),'image/webp'),true);
  });
  await test('server rejects forged file bytes and another admin upload path',async()=>{
    const prepared=await (await POST(request({phase:'prepare',type:'image/png',size:10}))).json();
    objects.set(prepared.path,new Blob(['not an img']));
    assert.equal((await POST(request({phase:'complete',path:prepared.path,type:'image/png',size:10}))).status,400);
    assert.equal(objects.has(prepared.path),false);
    assert.equal((await POST(request({phase:'complete',path:'incoming/bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb/cccccccc-cccc-4ccc-cccc-cccccccccccc.png',type:'image/png',size:10}))).status,400);
  });
  await test('client upload progress, server verification, cover URL, and article persistence',async()=>{
    const oldFetch=global.fetch,oldXHR=global.XMLHttpRequest;
    global.fetch=async(_url,options)=>POST(request(JSON.parse(options.body)));
    global.XMLHttpRequest=class {
      upload={}; status=200;
      open(_method,url){this.url=url;}
      setRequestHeader(){}
      send(form){objects.set(signedPaths.get(this.url),form.get('')); this.upload.onprogress({lengthComputable:true,loaded:10,total:10}); this.onload();}
    };
    try {
      const upload=load('lib/blog-image-upload-client.ts').uploadBlogImage;
      const progress=[];
      const png=new File([fs.readFileSync(path.join(root,'app/icon.png'))],'cover.png',{type:'image/png'});
      const url=await upload(png,n=>progress.push(n));
      assert.match(url,/\/covers\//); assert.equal(progress.at(-1),100); assert.ok(progress.includes(95));
      assert.equal([...objects.keys()].some(p=>p.startsWith('incoming/')),false);
      const current=await blogDb.getBlogPostById(post.id);
      assert.equal((await actions.saveBlogPostAction({...current,coverImage:url},false)).success,true);
      assert.equal((await blogDb.getBlogPostBySlug(current.slug)).coverImage,url);
      assert.equal(objects.size,1);
      const replacement=await upload(png,()=>{});
      assert.notEqual(replacement,url);
      assert.equal((await actions.saveBlogPostAction({...current,coverImage:replacement},false)).success,true);
      assert.equal(objects.size,2, 'replacing a cover retains the previous image');
    } finally {global.fetch=oldFetch;global.XMLHttpRequest=oldXHR;}
  });
  await test('migration seed preserves all six bundled articles verbatim',()=>{
    const sql=fs.readFileSync(path.join(root,'supabase/migrations/20261130_blog_posts.sql'),'utf8');
    const seed=JSON.parse(sql.split('$blog_seed$')[1]);
    const original=load('lib/sample-data.ts').initialBlogPosts;
    assert.equal(seed.length,6);
    for(const p of original){
      const row=seed.find(r=>r.id===p.id);
      assert.deepEqual({id:row.id,slug:row.slug,title:row.title,excerpt:row.excerpt,content:row.content,category:row.category,categorySlug:row.category_slug,readTime:row.read_time,publishedAt:row.published_at,coverImage:row.cover_image,author:row.author,tags:row.tags},p);
    }
  });
  await test('navbar scrolls away only on article routes and public page retains one H1',()=>{
    let pathname='/blog/example-article';
    mocks.set('next/navigation',{usePathname:()=>pathname});
    const Navbar=load('components/Navbar.tsx').default;
    for(const route of ['/blog/example-article','/blog/example-article/','/blog','/','/plans','/work']) {
      pathname=route;
      const markup=renderToStaticMarkup(React.createElement(Navbar));
      assert.match(markup,route.startsWith('/blog/')?/<header class="absolute /:/<header class="fixed /);
    }
    const source=fs.readFileSync(path.join(root,'app/(marketing)/blog/[slug]/page.tsx'),'utf8');
    assert.equal((source.match(/<h1[ >]/g)||[]).length,1);
    assert.ok(source.includes('lg:sticky lg:top-6'));
  });
  console.log(`\n${passed} isolated tests passed. Live Supabase RLS/Storage and browser flows are NOT covered.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
