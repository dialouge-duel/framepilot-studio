const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

test('local workspace keeps media and timeline state consistent across workflow steps', async () => {
  const source = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
  const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];
  // Compile the complete frontend and exercise actual event handlers with mocked browser storage.
  assert.doesNotThrow(() => new Function(script));
  const body = script.slice(0, script.indexOf("$('generate').addEventListener"));
  const ids = new Map(), selectors = new Map(), stored = new Map();
  function element(id = '') {
    return {
      id, innerHTML: '', textContent: id.startsWith('fp-create-asset') ? 'Checking saved media…' : '',
      isConnected: true, value: '', dataset: {}, files: [], checked: true, disabled: false, listeners: {},
      classList: {add(){}, remove(){}, toggle(){}},
      addEventListener(type, handler) { this.listeners[type] = handler; },
      async emit(type) { return await this.listeners[type]?.(); },
      getContext() { return {}; }, insertAdjacentHTML(){}, focus(){}
    };
  }
  function get(id) { if (!ids.has(id)) ids.set(id, element(id)); return ids.get(id); }
  const document = {getElementById: get, querySelectorAll: sel => selectors.get(sel) || [],
    querySelector: () => null, createElement: () => element()};
  const localStorage = {getItem: key => stored.get(key) || null, setItem: (key, value) => stored.set(key, value)};
  class MockFile { constructor(parts, name, opts){ this.name = name; this.type = opts.type; } }
  const api = new Function('document', 'localStorage', 'File', 'console', body +
    '\nreturn {set(s){state=s},get(){return state},setMedia(load,saveFn){loadSceneAsset=load;saveSceneAsset=saveFn},renderEditor,renderCreate,showTab,build,stubRender(){render=()=>{}},getRefresh(){return refreshEditorMedia}}'
  )(document, localStorage, MockFile, {warn(){}});
  const mediaInputs = [element(), element()], editorInputs = [element(), element()];
  mediaInputs.forEach((x, i) => x.dataset.sceneResult = String(i));
  editorInputs.forEach((x, i) => x.dataset.media = String(i));
  selectors.set('[data-scene-result]', mediaInputs);
  selectors.set('[data-media]', editorInputs);
  const duration = element(), caption = element();
  duration.dataset.duration = '0'; caption.dataset.caption = '1';
  selectors.set('[data-duration]', [duration]); selectors.set('[data-caption]', [caption]);
  const assets = new Map(), file = name => ({name, type: 'image/png'});
  api.setMedia(async (project, i) => assets.get(project + '-' + i) || null,
    async (project, i, f) => assets.set(project + '-' + i, {blob:f, name:f.name, type:f.type}));
  api.set({id:1, title:'test', brief:{idea:'test',duration:30,platform:'Instagram Reel',language:'English',tone:'Cinematic',audience:'a',goal:'buy',characters:''},
    scenes:[{index:1,beat:'HOOK',start:0,seconds:15,voice:'first',visual:'a'},{index:2,beat:'CTA',start:15,seconds:15,voice:'second',visual:'b'}]});
  api.renderCreate(); api.renderEditor(); await api.getRefresh()();
  assert.equal(get('fp-editor-status').textContent, '0 of 2 scenes have media.');
  mediaInputs[0].files = [file('first.png')]; await mediaInputs[0].emit('change');
  mediaInputs[1].files = [file('second.png')]; await mediaInputs[1].emit('change');
  api.showTab('editor'); await api.getRefresh()();
  assert.equal(get('fp-editor-status').textContent, '2 of 2 scenes have media.');
  editorInputs[0].files = [file('replacement.png')]; await editorInputs[0].emit('change');
  assert.equal(assets.get('1-0').name, 'replacement.png');
  assert.equal(get('fp-create-asset-0').textContent, 'Ready for editor · replacement.png');
  duration.value = '8'; await duration.emit('change');
  caption.checked = false; await caption.emit('change');
  const saved = JSON.parse(localStorage.getItem('fp-projects'))[0];
  assert.equal(saved.scenes[0].seconds, 8);
  assert.equal(saved.scenes[1].start, 8);
  assert.equal(saved.scenes[1].caption, false);
  api.stubRender(); get('idea').value = 'demo idea'; get('duration').value = '15';
  get('platform').value = 'Reel'; get('language').value = 'English'; get('tone').value = 'Cinematic'; get('goal').value = 'Buy now';
  api.build();
  assert.equal(api.get().scenes.length, 3);
  assert.equal(api.get().scenes[2].voice, 'Buy now');
  assert.equal(api.get().scenes.reduce((sum, scene) => sum + scene.seconds, 0), 15);
});
