"""将原景、装配工作室和所有渲染资源合为可直接打开的 HTML。"""
import base64,json,re,sys,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else ROOT/'delivery'
OUT.mkdir(exist_ok=True,parents=True)
def data(path,mime):
    """编码浏览器可直接读取的资源。"""
    return 'data:'+mime+';base64,'+base64.b64encode(path.read_bytes()).decode()
def js_literal(value):
    """防止打包内容中的结束标签提前关闭内联脚本。"""
    return json.dumps(value,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
def compile_entry(mode,folder):
    """各自构建两个可完全离线运行的单入口。"""
    subprocess.run([str(ROOT/'node_modules/.bin/vite'),'build','--mode',mode,'--outDir',str(folder),'--emptyOutDir'],cwd=ROOT,check=True)
def inline_entry(folder,name,boot,fonts=''):
    """保留 Vite 的执行顺序并内联样式、脚本和页面图像。"""
    s=(folder/(name+'.html')).read_text()
    if fonts:s=s.replace('<link rel="stylesheet" href="./memory-fonts/type.css">','<style>'+fonts+'</style>')
    def script(m):
        code=(folder/m.group(1)).read_text().replace('</script','<\\/script')
        return '<script>'+boot+'</script><script type="module">'+code+'</script>'
    s=re.sub(r'<script type="module"[^>]*src="([^"]+)"[^>]*></script>',script,s)
    s=re.sub(r'<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>',lambda m:'<style>'+(folder/m.group(1)).read_text()+'</style>',s)
    for f in ['mark.svg','opening.webp','opening-tall.webp']:
        if './'+f in s:s=s.replace('./'+f,data(folder/f,'image/svg+xml' if f.endswith('svg') else 'image/webp'))
    return s
build=ROOT/'node_modules/.cache/memory-offline'
main=build/'memory';atelier=build/'atelier'
compile_entry('memory-standalone',main);compile_entry('standalone',atelier)
pub=ROOT/'public'
toys={'./toys/'+f.name:data(f,'image/webp') for f in (pub/'toys').glob('*.webp')}
templates={'./templates/'+f.name:data(f,'image/webp') for f in (pub/'templates').glob('*.webp')}
legacy=inline_entry(atelier,'atelier','globalThis.embeddedMemory=parent.embeddedMemory;globalThis.embeddedToys='+js_literal(toys)+';globalThis.embeddedTemplates='+js_literal(templates)+';')
portraits={'portraits/'+f.name:data(f,'image/webp' if f.suffix=='.webp' else 'image/png' if f.suffix=='.png' else 'application/octet-stream') for f in (pub/'portraits').iterdir() if f.is_file() and f.name.endswith(('.gz','-thumb.webp','-cover.webp'))}
fonts=(pub/'memory-fonts/type.css').read_text()
for f in (pub/'memory-fonts').glob('*.woff2'):fonts=fonts.replace('./'+f.name,data(f,'font/woff2'))
content=inline_entry(main,'index','globalThis.embeddedMemory='+js_literal(portraits)+';globalThis.memoryAtelier='+js_literal(legacy)+';',fonts)
(OUT/'原景奶娃圣诞树.html').write_text(content)
