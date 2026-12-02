const {ItemView, Notice, Plugin, TFile} = require('obsidian');
const {createAtlasStore} = require('./model');
const {mountAtlas} = require('./ui');

const VIEW = 'galaxy-brain-atlas';
const TITLE = 'Galaxy Atlas';
const mapModes = new Set(['galaxy', 'brain']);

class GalaxyView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.ui = null;
    this.atlasMounted = false;
    this.atlasMode = 'galaxy';
  }
  getViewType() { return VIEW; }
  getDisplayText() { return TITLE; }
  getIcon() { return 'orbit'; }
  getState() { return {mode: this.atlasMode}; }
  async setState(state, result) {
    this.atlasMode = mapModes.has(state?.mode) ? state.mode : 'galaxy';
    this.ui?.setMode(this.atlasMode, {animate: false});
    await super.setState(state, result);
  }
  chooseMode(mode) {
    if (!mapModes.has(mode) || this.atlasMode === mode) return;
    this.atlasMode = mode;
    this.ui?.setMode(mode);
    this.plugin.app.workspace.requestSaveLayout();
  }
  async onOpen() {
    this.atlasMounted = true;
    this.contentEl.addClass('galaxy-brain-view');
    this.contentEl.createDiv({text: 'Opening your galaxies…'});
    this.addAction('house', 'Open Galaxy Home', () => this.plugin.openHome());
    await this.plugin.refresh();
    if (this.atlasMounted && !this.ui && this.plugin.currentModel) this.displayAtlasModel(this.plugin.currentModel);
  }
  displayAtlasModel(model) {
    if (!this.atlasMounted) return;
    if (this.ui) {
      this.ui.update(model);
      return;
    }
    this.contentEl.empty();
    this.ui = mountAtlas(this.contentEl, model, {
      initialMode: this.atlasMode,
      onModeChange: mode => this.chooseMode(mode),
      openNote: (path, pane) => this.plugin.openFile(path, pane),
      onError: err => new Notice(err?.message || 'This note could not be opened.')
    });
  }
  displayAtlasError(err) {
    if (!this.atlasMounted) return;
    if (this.ui) {
      new Notice('Galaxy Atlas could not refresh. '+err.message);
      return;
    }
    this.contentEl.empty();
    const panel = this.contentEl.createDiv({cls: 'galaxy-brain-loaderror'});
    panel.createEl('h2', {text:'Galaxy Atlas'});
    panel.createEl('p', {text:'Could not load the local map. '+err.message});
    const reload = panel.createEl('button', {text:'Retry'});
    reload.onclick = () => this.plugin.refresh();
    const home = panel.createEl('button', {text:'Open Galaxy Home'});
    home.onclick = () => this.plugin.openHome();
  }
  async onClose() {
    this.atlasMounted = false;
    this.ui?.destroy();
    this.ui = null;
    this.contentEl.removeClass('galaxy-brain-view');
    this.contentEl.empty();
  }
}

class GalaxyBrainAtlas extends Plugin {
  async onload() {
    this.disposed = false;
    this.opening = null;
    this.store = null;
    this.currentModel = null;
    this.reading = null;
    this.dirty = false;
    this.timer = null;
    this.registerView(VIEW, leaf => new GalaxyView(leaf, this));
    this.addRibbonIcon('orbit', 'Open Galaxy Atlas', () => this.activate());
    this.addCommand({id:'open', name:'Open galaxy explorer', callback:() => this.activate()});
    this.addCommand({id:'brain', name:'Show Brain view', callback:() => this.activate('brain')});
    this.addCommand({id:'galaxy', name:'Show Galaxy view', callback:() => this.activate('galaxy')});
    this.addCommand({id:'home', name:'Open Galaxy Home', callback:() => this.openHome()});
    this.addCommand({id:'find-note', name:'Find a star by note title', callback:async () => {
      const leaf = await this.activate();
      if (leaf?.view instanceof GalaxyView) leaf.view.ui?.focusSearch();
    }});
    this.registerObsidianProtocolHandler('galaxy-brain', params => this.activate(params?.mode));

    const vault=this.app.vault;
    this.registerEvent(vault.on('create', file => {
      if (file instanceof TFile && file.extension==='md') this.schedule();
    }));
    this.registerEvent(vault.on('modify', file => {
      if (file instanceof TFile && file.extension==='md') {
        this.store?.invalidate(file.path);
        this.schedule();
      }
    }));
    this.registerEvent(vault.on('rename', (file,oldPath) => {
      this.store?.rename(oldPath,file.path);
      this.schedule();
    }));
    this.registerEvent(vault.on('delete', file => {
      this.store?.remove(file.path);
      this.schedule();
    }));
    this.registerEvent(this.app.metadataCache.on('resolved', () => this.schedule()));
    this.registerEvent(this.app.metadataCache.on('changed', file => {
      this.store?.invalidate(file.path);
      this.schedule();
    }));
    this.register(() => {
      this.disposed=true;
      clearTimeout(this.timer);
    });
    const saved=await this.loadData() || {};
    if (!saved.opened) this.app.workspace.onLayoutReady(async () => {
      if (this.disposed) return;
      const leaf=await this.activate();
      if (leaf && !this.disposed) await this.saveData({...saved,opened:true});
    });
  }
  async activate(mode) {
    if (this.disposed) return null;
    const started = !this.opening;
    if (started) this.opening = this.openAtlasLeaf();
    try {
      const leaf = await this.opening;
      if (leaf?.view instanceof GalaxyView) leaf.view.chooseMode(mode);
      return leaf;
    }
    catch (err) { new Notice('Galaxy Atlas could not open. '+err.message); return null; }
    finally { if (started) this.opening = null; }
  }
  async openAtlasLeaf() {
    const workspace=this.app.workspace;
    let leaf=workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {
      leaf=workspace.getLeaf('tab');
      await leaf.setViewState({type:VIEW,active:true});
    }
    await workspace.revealLeaf(leaf);
    return leaf;
  }
  async openFile(path, pane=true) {
    const file=this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error('This note moved or was removed. Refresh the atlas and try again.');
    const workspace=this.app.workspace;
    if (pane!=='split') {
      const existing=workspace.getLeavesOfType('markdown').find(leaf=>leaf.view.file?.path===path);
      if (existing) {
        await workspace.revealLeaf(existing);
        return;
      }
    }
    const leaf=workspace.getLeaf(pane==='split'?'split':'tab');
    await leaf.openFile(file,{active:true});
    await workspace.revealLeaf(leaf);
  }
  openHome() {
    return this.openFile('Galaxy Home.md').catch(err=>new Notice(err.message));
  }
  schedule() {
    if (this.disposed || !this.app.workspace.getLeavesOfType(VIEW).length) return;
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>this.refresh(),220);
  }
  async refresh() {
    if (this.disposed) return;
    this.dirty = true;
    if (this.reading) return this.reading;
    this.reading=this.readModels();
    try { await this.reading; }
    finally { this.reading=null; }
  }
  async readModels() {
    try {
      if (!this.store) {
        const seedPath=this.app.vault.configDir+'/plugins/'+this.manifest.id+'/atlas-seed.json';
        this.store=await createAtlasStore(this.app,{seedPath});
      }
      while (this.dirty && !this.disposed) {
        this.dirty=false;
        const model=await this.store.snapshot();
        if (this.disposed || this.dirty) continue;
        this.currentModel=model;
        for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
          if (leaf.view instanceof GalaxyView) leaf.view.displayAtlasModel(model);
        }
      }
    } catch (err) {
      if (this.disposed) return;
      for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
        if (leaf.view instanceof GalaxyView) leaf.view.displayAtlasError(err);
      }
    }
  }
}
module.exports=GalaxyBrainAtlas;
