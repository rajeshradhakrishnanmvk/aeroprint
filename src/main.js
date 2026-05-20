import { Editor } from './editor.js';
import { Modeler } from './modeler.js';
import { Slicer } from './slicer.js';
import { Simulator } from './simulator.js';
import { SoundSynth } from './audio.js';

// Application Global State
const state = {
  template: 'std-window', // std-window, arch-window, slope-window, std-door, sliding-door
  width: 800,
  height: 1200,
  depth: 70,
  frameWidth: 50,
  cols: 2,
  rows: 2,
  mullionWidth: 25,
  archHeight: 300,
  leftHeight: 1200,
  rightHeight: 800,
  material: 'wood-dark',
  glassType: 'glass-clear',
  
  // Slicing parameters
  layerHeight: 0.20,
  infillDensity: 15,
  infillPattern: 'grid',
  printSpeed: 100,
  filamentMaterial: 'pla',
  filamentColor: '#ff3e3e',
  filamentCost: 25,
  
  // App system states
  slicedJob: null,
  isJobDirty: true, // true if model changed since last slice
  viewMode: 'elevation',
  rotation: 0,
  canvasMode: '2d',
  autoRotate: false
};

// Coordinator class
class App {
  constructor() {
    this.editor = null;
    this.modeler = null;
    this.simulator = null;
    this.sound = null;
    
    // Core HTML elements
    this.loadingOverlay = document.getElementById('simulator-loading');
    this.globalStatusText = document.getElementById('global-status-text');
    this.globalStatusInd = document.getElementById('global-status-indicator');
    
    this.init();
  }

  init() {
    // 1. Instantiate modules
    this.editor = new Editor(
      document.getElementById('editor-svg'),
      this.onEditorChange.bind(this)
    );
    
    this.modeler = new Modeler(
      document.getElementById('canvas-3d-view')
    );
    
    this.sound = new SoundSynth();
    
    this.simulator = new Simulator(
      document.getElementById('simulator-3d-canvas-container'),
      this.onSimulatorProgress.bind(this),
      this.onSimulatorLog.bind(this),
      this.onSimulatorAudioPitch.bind(this)
    );
    
    // 2. Bind DOM Event Listeners
    this.setupTabControls();
    this.setupSidebarControls();
    this.setupSimulatorControls();
    this.setupPresetDefaults();
    
    // Instantiate Guided Wizard
    this.wizard = new GuidedWizard(this);
    
    // Sync initial template to canvas archetype select
    const canvasSelect = document.getElementById('canvas-archetype-select');
    if (canvasSelect) canvasSelect.value = state.template;
    
    // 3. Initial draw
    this.updateAll();
    
    // 4. Initialize Lucide Icons
    lucide.createIcons();
  }

  // --- TAB NAVIGATION ---
  setupTabControls() {
    const tabs = document.querySelectorAll('.tab-btn');
    tabs.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-tab');
        
        // Update active tab buttons
        tabs.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        // Show/hide tab panels
        document.querySelectorAll('.tab-content').forEach(content => {
          content.classList.remove('active');
        });
        document.getElementById(targetTab).classList.add('active');
        
        // Trigger resize events so canvases adapt to their container sizes
        this.modeler.onWindowResize();
        this.simulator.onWindowResize();
        
        if (targetTab === 'simulator-tab' && state.isJobDirty) {
          this.runSlicer();
        }
      });
    });
    
    // Click "Slicing Parameters" button -> switches to Slicer tab and focuses sidebar
    document.getElementById('btn-slice-redirect').addEventListener('click', () => {
      document.getElementById('nav-simulator-btn').click();
    });
  }

  // --- DESIGN SIDEBAR INPUTS ---
  setupSidebarControls() {
    // Template buttons
    const archetypeBtns = document.querySelectorAll('.archetype-btn');
    archetypeBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        archetypeBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        const template = btn.getAttribute('data-template');
        state.template = template;
        state.isJobDirty = true;
        
        // Sync canvas select dropdown
        const canvasSelect = document.getElementById('canvas-archetype-select');
        if (canvasSelect) canvasSelect.value = template;
        
        // Hide/show archetype specific configuration groups
        document.getElementById('group-arched-opts').style.display = template === 'arch-window' ? 'block' : 'none';
        document.getElementById('group-sloped-opts').style.display = template === 'slope-window' ? 'block' : 'none';
        
        // Adapt grid inputs based on door vs window
        const colsRow = document.getElementById('opt-cols');
        const rowsRow = document.getElementById('row-rows');
        const mullRow = document.getElementById('row-mullion-width');
        
        if (template.includes('door')) {
          colsRow.max = 3;
          rowsRow.style.display = template === 'std-door' ? 'block' : 'none';
          mullRow.style.display = 'none';
        } else {
          colsRow.max = 4;
          rowsRow.style.display = 'block';
          mullRow.style.display = 'block';
        }
        
        this.setupPresetDefaults();
        this.updateAll();
      });
    });

    // Canvas select dropdown for archetypes (used when Design sidebar is hidden)
    const canvasSelect = document.getElementById('canvas-archetype-select');
    if (canvasSelect) {
      canvasSelect.addEventListener('change', (e) => {
        const template = e.target.value;
        state.template = template;
        state.isJobDirty = true;
        
        // Sync sidebar buttons active state
        archetypeBtns.forEach(b => {
          if (b.getAttribute('data-template') === template) b.classList.add('active');
          else b.classList.remove('active');
        });
        
        // Hide/show archetype specific configuration groups
        document.getElementById('group-arched-opts').style.display = template === 'arch-window' ? 'block' : 'none';
        document.getElementById('group-sloped-opts').style.display = template === 'slope-window' ? 'block' : 'none';
        
        // Adapt grid inputs based on door vs window
        const colsRow = document.getElementById('opt-cols');
        const rowsRow = document.getElementById('row-rows');
        const mullRow = document.getElementById('row-mullion-width');
        
        if (template.includes('door')) {
          colsRow.max = 3;
          rowsRow.style.display = template === 'std-door' ? 'block' : 'none';
          mullRow.style.display = 'none';
        } else {
          colsRow.max = 4;
          rowsRow.style.display = 'block';
          mullRow.style.display = 'block';
        }
        
        this.setupPresetDefaults();
        this.updateAll();
      });
    }

    // Wireframe toggle
    document.getElementById('btn-toggle-wireframe').addEventListener('click', () => {
      this.modeler.toggleWireframe();
    });
    
    // Reset camera buttons
    document.getElementById('btn-reset-cam-preview').addEventListener('click', () => {
      this.modeler.resetCamera();
    });

    // View mode toggle
    const toggleViewBtn = document.getElementById('btn-toggle-view-mode');
    if (toggleViewBtn) {
      toggleViewBtn.addEventListener('click', () => {
        state.viewMode = state.viewMode === 'elevation' ? 'die-simulation' : 'elevation';
        
        // Update button visual state
        const btnText = toggleViewBtn.querySelector('span');
        const btnIcon = toggleViewBtn.querySelector('i');
        
        if (state.viewMode === 'die-simulation') {
          toggleViewBtn.classList.add('active');
          if (btnText) btnText.textContent = 'Elevation View';
          if (btnIcon) btnIcon.setAttribute('data-lucide', 'layout');
        } else {
          toggleViewBtn.classList.remove('active');
          if (btnText) btnText.textContent = 'Extrusion Die View';
          if (btnIcon) btnIcon.setAttribute('data-lucide', 'layers');
        }
        lucide.createIcons(); // Re-render Lucide icons
        
        this.updateAll();
      });
    }

    // Canvas rotation slider
    const rotSlider = document.getElementById('canvas-rotation-slider');
    const rotVal = document.getElementById('canvas-rotation-val');
    if (rotSlider) {
      rotSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        state.rotation = val;
        if (rotVal) rotVal.textContent = `${val}°`;
        this.updateAll();
      });
    }

    // 2D / 3D Canvas toggling
    const btnCanvas2d = document.getElementById('btn-canvas-2d');
    const btnCanvas3d = document.getElementById('btn-canvas-3d');
    const canvas2dView = document.getElementById('canvas-2d-view');
    const canvas3dView = document.getElementById('canvas-3d-view');
    const btnAutoRotate = document.getElementById('btn-toggle-autorotate');
    const rotationSliderControl = document.getElementById('canvas-rotation-control');

    const setCanvasMode = (mode) => {
      state.canvasMode = mode;
      if (mode === '3d') {
        if (btnCanvas2d) {
          btnCanvas2d.classList.remove('active');
          btnCanvas2d.style.background = 'transparent';
          btnCanvas2d.style.color = 'var(--text-muted)';
        }
        if (btnCanvas3d) {
          btnCanvas3d.classList.add('active');
          btnCanvas3d.style.background = 'var(--color-accent)';
          btnCanvas3d.style.color = 'white';
        }
        if (canvas2dView) canvas2dView.style.display = 'none';
        if (canvas3dView) canvas3dView.style.display = 'block';
        if (btnAutoRotate) btnAutoRotate.style.display = 'block';
        if (rotationSliderControl) rotationSliderControl.style.display = 'none';
        
        this.modeler.onWindowResize();
        this.modeler.update3D(state);
      } else {
        if (btnCanvas3d) {
          btnCanvas3d.classList.remove('active');
          btnCanvas3d.style.background = 'transparent';
          btnCanvas3d.style.color = 'var(--text-muted)';
        }
        if (btnCanvas2d) {
          btnCanvas2d.classList.add('active');
          btnCanvas2d.style.background = 'var(--color-accent)';
          btnCanvas2d.style.color = 'white';
        }
        if (canvas3dView) canvas3dView.style.display = 'none';
        if (canvas2dView) canvas2dView.style.display = 'block';
        if (btnAutoRotate) btnAutoRotate.style.display = 'none';
        if (rotationSliderControl) rotationSliderControl.style.display = 'flex';
      }
    };

    if (btnCanvas2d) btnCanvas2d.addEventListener('click', () => setCanvasMode('2d'));
    if (btnCanvas3d) btnCanvas3d.addEventListener('click', () => setCanvasMode('3d'));

    // Auto rotate toggle
    if (btnAutoRotate) {
      btnAutoRotate.addEventListener('click', () => {
        state.autoRotate = !state.autoRotate;
        this.modeler.controls.autoRotate = state.autoRotate;
        
        const btnText = btnAutoRotate.querySelector('span');
        const btnIcon = btnAutoRotate.querySelector('i');
        
        if (state.autoRotate) {
          btnAutoRotate.classList.add('active');
          btnAutoRotate.style.background = 'var(--color-accent)';
          btnAutoRotate.style.color = 'white';
          if (btnIcon) btnIcon.setAttribute('data-lucide', 'pause');
        } else {
          btnAutoRotate.classList.remove('active');
          btnAutoRotate.style.background = 'rgba(0,0,0,0.25)';
          btnAutoRotate.style.color = 'white';
          if (btnIcon) btnIcon.setAttribute('data-lucide', 'play');
        }
        lucide.createIcons();
      });
    }

    // Map all sliders
    const sliders = [
      { id: 'dim-width', key: 'width', labelId: 'val-width', suffix: ' mm' },
      { id: 'dim-height', key: 'height', labelId: 'val-height', suffix: ' mm' },
      { id: 'dim-depth', key: 'depth', labelId: 'val-depth', suffix: ' mm' },
      { id: 'dim-frame-width', key: 'frame-width', labelId: 'val-frame-width', suffix: ' mm' },
      { id: 'opt-arch-height', key: 'archHeight', labelId: 'val-arch-height', suffix: ' mm' },
      { id: 'opt-left-height', key: 'leftHeight', labelId: 'val-left-height', suffix: ' mm' },
      { id: 'opt-right-height', key: 'rightHeight', labelId: 'val-right-height', suffix: ' mm' },
      { id: 'opt-cols', key: 'cols', labelId: 'val-cols', suffix: '' },
      { id: 'opt-rows', key: 'rows', labelId: 'val-rows', suffix: '' },
      { id: 'dim-mullion-width', key: 'mullionWidth', labelId: 'val-mullion-width', suffix: ' mm' },
      { id: 'slice-infill-density', key: 'infillDensity', labelId: 'val-infill-density', suffix: '%' },
      { id: 'slice-print-speed', key: 'printSpeed', labelId: 'val-print-speed', suffix: ' mm/s' },
      { id: 'filament-cost', key: 'filamentCost', labelId: 'val-filament-cost', suffix: ' $/kg' }
    ];

    sliders.forEach(s => {
      const el = document.getElementById(s.id);
      if (!el) return;
      
      el.addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        state[s.key === 'frame-width' ? 'frameWidth' : s.key] = val;
        
        // Update label text
        document.getElementById(s.labelId).textContent = val + s.suffix;
        
        // Flag job dirty for geometry alterations
        if (s.id.startsWith('dim') || s.id.startsWith('opt')) {
          state.isJobDirty = true;
        }
        
        this.updateAll();
      });
    });

    // Slicer selectors
    document.getElementById('slice-layer-height').addEventListener('change', (e) => {
      state.layerHeight = parseFloat(e.target.value);
      state.isJobDirty = true;
    });

    document.getElementById('slice-infill-pattern').addEventListener('change', (e) => {
      state.infillPattern = e.target.value;
      state.isJobDirty = true;
    });

    document.getElementById('filament-material').addEventListener('change', (e) => {
      state.filamentMaterial = e.target.value;
      state.isJobDirty = true;
    });

    // Material & Glass selectors
    document.getElementById('select-material').addEventListener('change', (e) => {
      state.material = e.target.value;
      this.updateAll();
    });

    document.getElementById('select-glass').addEventListener('change', (e) => {
      state.glassType = e.target.value;
      this.updateAll();
    });

    // Filament Color selection dots
    const dots = document.querySelectorAll('.color-dot');
    dots.forEach(dot => {
      dot.addEventListener('click', () => {
        dots.forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
        state.filamentColor = dot.getAttribute('data-color');
        state.isJobDirty = true;
      });
    });
  }

  // --- SIMULATOR PLAYBACK CONTROLS ---
  setupSimulatorControls() {
    const playBtn = document.getElementById('btn-sim-play');
    const pauseBtn = document.getElementById('btn-sim-pause');
    const stopBtn = document.getElementById('btn-sim-stop');
    const speedSlider = document.getElementById('sim-speed-slider');
    const progressSlider = document.getElementById('sim-progress-slider');
    const layerInspector = document.getElementById('layer-inspector-slider');
    
    // Sound switch
    document.getElementById('toggle-sound').addEventListener('change', (e) => {
      this.sound.enable(e.target.checked);
    });

    // Slicer Run button
    const sliceBtn = document.getElementById('btn-run-slicer');
    sliceBtn.addEventListener('click', () => {
      this.runSlicer();
    });

    // Play print job
    playBtn.addEventListener('click', () => {
      if (this.simulator.isHeating) {
        // Overlay banner
        document.getElementById('heating-overlay').style.display = 'flex';
      } else if (!this.simulator.isPrinting) {
        document.getElementById('heating-overlay').style.display = 'flex';
        this.simulator.startSimulation();
      } else {
        this.simulator.startSimulation();
      }
      
      this.updateGlobalStatus('busy', 'Printing...');
      playBtn.disabled = true;
      pauseBtn.disabled = false;
      stopBtn.disabled = false;
    });

    // Pause print job
    pauseBtn.addEventListener('click', () => {
      this.simulator.pauseSimulation();
      this.updateGlobalStatus('ready', 'Simulation Paused');
      playBtn.disabled = false;
      pauseBtn.disabled = true;
    });

    // Cancel print job
    stopBtn.addEventListener('click', () => {
      this.simulator.resetSimulation();
      this.updateGlobalStatus('ready', 'Simulation Cancelled');
      playBtn.disabled = false;
      pauseBtn.disabled = true;
      stopBtn.disabled = true;
    });

    // Playback Speed
    speedSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      this.simulator.speedMultiplier = val;
      document.getElementById('sim-speed-val').textContent = `${val}x`;
    });

    // Layer Inspector slider scrub
    layerInspector.addEventListener('input', (e) => {
      const layerIdx = parseInt(e.target.value) - 1;
      this.draw2DLayerPreview(layerIdx);
    });

    // Focus Camera on nozzle
    let cameraTracking = false;
    const focusBtn = document.getElementById('btn-toggle-cam-track');
    focusBtn.addEventListener('click', () => {
      cameraTracking = !cameraTracking;
      if (cameraTracking) {
        focusBtn.classList.add('btn-primary');
        focusBtn.classList.remove('btn-secondary');
        // Override controls update to track nozzle position
        this.simulator.controls.enableDamping = false;
        this.simulator.controls.target.copy(this.simulator.nozzleMesh.position);
      } else {
        focusBtn.classList.remove('btn-primary');
        focusBtn.classList.add('btn-secondary');
        this.simulator.controls.enableDamping = true;
        this.simulator.controls.target.set(0, 20, 0);
      }
    });

    // Export G-code file
    document.getElementById('btn-export-gcode').addEventListener('click', () => {
      if (!state.slicedJob) return;
      
      const blob = new Blob([state.slicedJob.gcode], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `aeroprint_${state.template}.gcode`;
      link.click();
      URL.revokeObjectURL(url);
    });

    // Clear console output
    document.getElementById('btn-clear-console').addEventListener('click', () => {
      const consoleLog = document.getElementById('console-logs');
      consoleLog.innerHTML = '<div class="console-line system">Console cleared.</div>';
    });
  }

  // --- COORDINATOR STATE HANDLERS ---
  onEditorChange(updates) {
    Object.keys(updates).forEach(key => {
      state[key] = updates[key];
      
      // Update sidebar slider positions and numbers to match drag modifications
      let id = '';
      let labelId = '';
      let suffix = ' mm';
      if (key === 'width') { id = 'dim-width'; labelId = 'val-width'; }
      else if (key === 'height') { id = 'dim-height'; labelId = 'val-height'; }
      else if (key === 'archHeight') { id = 'opt-arch-height'; labelId = 'val-arch-height'; }
      else if (key === 'leftHeight') { id = 'opt-left-height'; labelId = 'val-left-height'; }
      else if (key === 'rightHeight') { id = 'opt-right-height'; labelId = 'val-right-height'; }
      else if (key === 'depth') { id = 'dim-depth'; labelId = 'val-depth'; }
      else if (key === 'frameWidth') { id = 'dim-frame-width'; labelId = 'val-frame-width'; }
      
      if (id) {
        const slider = document.getElementById(id);
        if (slider) {
          slider.value = updates[key];
          document.getElementById(labelId).textContent = updates[key] + suffix;
        }
      }
    });
    
    state.isJobDirty = true;
    this.updateAll();
  }

  // Synchronise state elements between editor, modeler and simulator
  updateAll() {
    this.editor.update2D(state);
    this.modeler.update3D(state);
    this.updateDieMetrics();
  }

  updateDieMetrics() {
    const metricsPanel = document.getElementById('die-metrics-panel');
    if (!metricsPanel) return;
    
    if (state.viewMode === 'die-simulation') {
      metricsPanel.style.display = 'block';
      
      const depth = state.depth;
      const frameWidth = state.frameWidth;
      const ccd = Math.sqrt(depth * depth + frameWidth * frameWidth);
      const ccdFormatted = ccd.toFixed(1);
      
      const dieLimit = 180; // 180 mm limit
      const statusBadge = document.getElementById('die-metric-status');
      const ccdVal = document.getElementById('die-metric-ccd');
      
      if (ccdVal) ccdVal.textContent = `${ccdFormatted} mm`;
      
      if (statusBadge) {
        if (ccd <= dieLimit) {
          statusBadge.textContent = 'PASS';
          statusBadge.style.backgroundColor = 'rgba(16, 185, 129, 0.2)';
          statusBadge.style.border = '1px solid rgba(16, 185, 129, 0.4)';
          statusBadge.style.color = '#10b981';
        } else {
          statusBadge.textContent = 'FAIL (EXCEEDS LIMIT)';
          statusBadge.style.backgroundColor = 'rgba(239, 68, 68, 0.2)';
          statusBadge.style.border = '1px solid rgba(239, 68, 68, 0.4)';
          statusBadge.style.color = '#ef4444';
        }
      }
      
      // Calculate realistic uPVC/aluminum frame solid area and perimeter
      // Wall thickness: 3.0mm
      const wallT = 3.0;
      
      // Perimeter is outer perimeter + inner perimeter (approx outer - glazing pocket cutout)
      const outerP = 2 * (depth + frameWidth);
      const innerP = outerP - (2 * 3); // approximate inner wall perimeter
      const webLength = depth * 1.5 + frameWidth * 2; // internal dividing webs
      const totalWebLength = outerP + innerP + webLength;
      
      const solidArea = Math.round(totalWebLength * wallT);
      const totalPerimeter = Math.round(totalWebLength * 2);
      const complexity = totalPerimeter / solidArea;
      
      const areaVal = document.getElementById('die-metric-area');
      const periVal = document.getElementById('die-metric-perimeter');
      const compVal = document.getElementById('die-metric-complexity');
      
      if (areaVal) areaVal.textContent = `${solidArea} mm²`;
      if (periVal) periVal.textContent = `${totalPerimeter} mm`;
      if (compVal) compVal.textContent = complexity.toFixed(2);
    } else {
      metricsPanel.style.display = 'none';
    }
  }

  onSimulatorProgress(pct, activeLayerIdx) {
    // Update progress bar
    const progressSlider = document.getElementById('sim-progress-slider');
    const progressPercent = document.getElementById('sim-progress-percent');
    
    if (progressSlider) progressSlider.value = pct * 10; // scaled 0 to 1000
    if (progressPercent) progressPercent.textContent = `${pct}%`;
    
    // Update layer indicators
    const layerActiveVal = document.getElementById('layer-active-val');
    if (layerActiveVal && activeLayerIdx !== undefined) {
      const curL = activeLayerIdx + 1;
      layerActiveVal.textContent = curL;
      
      // Sync layer preview canvas
      const inspectorSlider = document.getElementById('layer-inspector-slider');
      if (inspectorSlider && !inspectorSlider.disabled) {
        inspectorSlider.value = curL;
        this.draw2DLayerPreview(activeLayerIdx);
      }
    }
    
    // Reset play buttons when completed
    if (pct >= 100) {
      document.getElementById('btn-sim-play').disabled = false;
      document.getElementById('btn-sim-pause').disabled = true;
      document.getElementById('btn-sim-stop').disabled = true;
      this.updateGlobalStatus('ready', 'Print Job Completed');
    }
  }

  onSimulatorAudioPitch(pitch) {
    this.sound.setPitch(pitch);
  }

  onSimulatorLog(message, type) {
    this.logToConsole(message, type);
  }

  // --- SLICER COMPUTATION METHOD ---
  runSlicer() {
    this.loadingOverlay.style.display = 'flex';
    this.updateGlobalStatus('busy', 'Slicing Model...');
    this.logToConsole("Slicing 3D model geometry...", "system");
    
    // Timeout of 250ms to let browser render loading spinner before CPU heavy slice
    setTimeout(() => {
      try {
        const sliced = Slicer.slice(state);
        state.slicedJob = sliced;
        state.isJobDirty = false;
        
        // 1. Update UI panel calculation stats cards
        document.getElementById('stat-print-time').textContent = sliced.stats.printTime;
        document.getElementById('stat-total-layers').textContent = sliced.stats.totalLayers;
        document.getElementById('stat-filament-len').textContent = sliced.stats.filamentLength;
        document.getElementById('stat-filament-wt').textContent = sliced.stats.filamentWeight;
        document.getElementById('stat-material-cost').textContent = sliced.stats.materialCost;
        document.getElementById('stat-gcode-lines').textContent = `${sliced.stats.gcodeLines} commands`;
        
        document.getElementById('layer-total-val').textContent = sliced.stats.totalLayers;
        document.getElementById('layer-active-val').textContent = '1';
        
        // 2. Configure sliders
        const inspectorSlider = document.getElementById('layer-inspector-slider');
        inspectorSlider.min = 1;
        inspectorSlider.max = sliced.stats.totalLayers;
        inspectorSlider.value = 1;
        inspectorSlider.disabled = false;
        
        const progSlider = document.getElementById('sim-progress-slider');
        progSlider.value = 0;
        progSlider.disabled = false;
        
        // 3. Enable play, export buttons
        document.getElementById('btn-sim-play').disabled = false;
        document.getElementById('btn-export-gcode').disabled = false;
        
        this.loadingOverlay.style.display = 'none';
        this.updateGlobalStatus('ready', 'Model Sliced');
        this.logToConsole(`Slicing completed. Estimated time: ${sliced.stats.printTime}. Filament: ${sliced.stats.filamentWeight}.`, "system");
        
        // 4. Load G-code into 3D printer simulator
        // Pass modeler.buildSolidMeshFlat as a delegate so simulator can construct clipped solid previews
        this.simulator.loadJob(sliced, state, this.modeler.buildSolidMeshFlat.bind(this.modeler));
        
        // 5. Draw first layer on 2D preview canvas
        this.draw2DLayerPreview(0);
      } catch (err) {
        console.error("Slicer Error: ", err);
        this.loadingOverlay.style.display = 'none';
        this.updateGlobalStatus('ready', 'Slicing Failed');
        this.logToConsole(`Slicing failed: ${err.message}`, "warning");
      }
    }, 250);
  }

  // --- 2D LAYER VECTOR DRAWING CANVAS ---
  draw2DLayerPreview(layerIdx) {
    if (!state.slicedJob || !state.slicedJob.layers[layerIdx]) return;
    
    const layer = state.slicedJob.layers[layerIdx];
    const canvas = document.getElementById('layer-path-canvas');
    const ctx = canvas.getContext('2d');
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Set coordinate mapping
    // Bed size is 220x220. Canvas width/height is 220px. 
    // We map 0..220 directly to 0..220 pixels! Beautiful!
    // But in canvas, Y increases downwards. In printer bed, Y increases upwards.
    // So we flip Y axis: Y_canvas = 220 - Y_printer
    
    // Draw Travel moves (blue)
    ctx.strokeStyle = '#0066cc';
    ctx.lineWidth = 0.5;
    layer.travel.forEach(l => {
      ctx.beginPath();
      ctx.moveTo(l.x1, 220 - l.y1);
      ctx.lineTo(l.x2, 220 - l.y2);
      ctx.stroke();
    });
    
    // Draw Infill lines (pink)
    ctx.strokeStyle = '#ff007f';
    ctx.lineWidth = 0.8;
    layer.infill.forEach(l => {
      ctx.beginPath();
      ctx.moveTo(l.x1, 220 - l.y1);
      ctx.lineTo(l.x2, 220 - l.y2);
      ctx.stroke();
    });
    
    // Draw Inner perimeters (yellow)
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 1.0;
    layer.inner.forEach(l => {
      ctx.beginPath();
      ctx.moveTo(l.x1, 220 - l.y1);
      ctx.lineTo(l.x2, 220 - l.y2);
      ctx.stroke();
    });
    
    // Draw Outer perimeters (orange)
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 1.2;
    layer.outer.forEach(l => {
      ctx.beginPath();
      ctx.moveTo(l.x1, 220 - l.y1);
      ctx.lineTo(l.x2, 220 - l.y2);
      ctx.stroke();
    });
  }

  // --- UI GENERAL UTILITIES ---
  setupPresetDefaults() {
    // Apply reasonable default columns/rows presets for new templates
    const t = state.template;
    
    if (t === 'std-window') {
      state.cols = 2;
      state.rows = 2;
    } else if (t === 'arch-window') {
      state.cols = 3;
      state.rows = 1;
    } else if (t === 'slope-window') {
      state.cols = 2;
      state.rows = 2;
    } else if (t === 'std-door') {
      state.cols = 1;
      state.rows = 3;
    } else if (t === 'sliding-door') {
      state.cols = 2;
      state.rows = 1;
    }
    
    // Synchronize UI inputs to match presets
    const colsSlider = document.getElementById('opt-cols');
    const colsVal = document.getElementById('val-cols');
    if (colsSlider && colsVal) {
      colsSlider.value = state.cols;
      colsVal.textContent = state.cols;
    }
    
    const rowsSlider = document.getElementById('opt-rows');
    const rowsVal = document.getElementById('val-rows');
    if (rowsSlider && rowsVal) {
      rowsSlider.value = state.rows;
      rowsVal.textContent = state.rows;
    }
  }

  updateGlobalStatus(status, text) {
    this.globalStatusText.textContent = text;
    this.globalStatusInd.className = `status-indicator ${status}`;
  }

  logToConsole(lineText, type = 'system') {
    const consoleBody = document.getElementById('console-logs');
    if (!consoleBody) return;
    
    const div = document.createElement('div');
    div.className = `console-line ${type}`;
    
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    div.textContent = `[${time}] ${lineText}`;
    
    consoleBody.appendChild(div);
    consoleBody.scrollTop = consoleBody.scrollHeight; // Auto-scroll
  }
}

// Start app on DOMContentLoaded
window.addEventListener('DOMContentLoaded', () => {
  window.AeroApp = new App();
});

// INTERACTIVE GUIDED DESIGNER WIZARD
class GuidedWizard {
  constructor(app) {
    this.app = app;
    this.currentStep = 0;
    this.activeHighlightElement = null;

    this.steps = [
      {
        title: "Choose Archetype",
        desc: "Select a window or door style to start. A Standard Window is perfect for general buildings, while sliding and sloped options fit custom architecture.",
        elementId: "canvas-archetype-select",
        setup: () => {
          // Set to Elevation view and 2D mode
          const toggleBtn = document.getElementById('btn-toggle-view-mode');
          if (state.viewMode !== 'elevation' && toggleBtn) {
            state.viewMode = 'elevation';
            const btnText = toggleBtn.querySelector('span');
            const btnIcon = toggleBtn.querySelector('i');
            if (btnText) btnText.textContent = 'Extrusion Die View';
            if (btnIcon) btnIcon.setAttribute('data-lucide', 'layers');
            lucide.createIcons();
          }
          const btn2d = document.getElementById('btn-canvas-2d');
          if (btn2d) {
            btn2d.click();
          }
        }
      },
      {
        title: "Set Dimensions",
        desc: "Adjust the width, height, and frame thickness. Drag the outer glowing circular handles directly on the canvas, or use the sliders in the design panel.",
        elementId: "editor-svg",
        setup: () => {
          const toggleBtn = document.getElementById('btn-toggle-view-mode');
          if (state.viewMode !== 'elevation' && toggleBtn) {
            state.viewMode = 'elevation';
            const btnText = toggleBtn.querySelector('span');
            const btnIcon = toggleBtn.querySelector('i');
            if (btnText) btnText.textContent = 'Extrusion Die View';
            if (btnIcon) btnIcon.setAttribute('data-lucide', 'layers');
            lucide.createIcons();
          }
          const btn2d = document.getElementById('btn-canvas-2d');
          if (btn2d) {
            btn2d.click();
          }
        }
      },
      {
        title: "Configure Dividers",
        desc: "Split your window or door into multiple panels (mullions). Use the 'Columns' and 'Rows' sliders in the design settings panel to adjust structure.",
        elementId: "opt-cols",
        setup: () => {
          const toggleBtn = document.getElementById('btn-toggle-view-mode');
          if (state.viewMode !== 'elevation' && toggleBtn) {
            state.viewMode = 'elevation';
            const btnText = toggleBtn.querySelector('span');
            const btnIcon = toggleBtn.querySelector('i');
            if (btnText) btnText.textContent = 'Extrusion Die View';
            if (btnIcon) btnIcon.setAttribute('data-lucide', 'layers');
            lucide.createIcons();
          }
          const btn2d = document.getElementById('btn-canvas-2d');
          if (btn2d) {
            btn2d.click();
          }
        }
      },
      {
        title: "Select Materials",
        desc: "Change the frame material (e.g. white PVC, timber, or dark steel) and glazing styles (clear glass, frosted, or tinted) from the sidebar.",
        elementId: "opt-material",
        setup: () => {
          const toggleBtn = document.getElementById('btn-toggle-view-mode');
          if (state.viewMode !== 'elevation' && toggleBtn) {
            state.viewMode = 'elevation';
            const btnText = toggleBtn.querySelector('span');
            const btnIcon = toggleBtn.querySelector('i');
            if (btnText) btnText.textContent = 'Extrusion Die View';
            if (btnIcon) btnIcon.setAttribute('data-lucide', 'layers');
            lucide.createIcons();
          }
          const btn2d = document.getElementById('btn-canvas-2d');
          if (btn2d) {
            btn2d.click();
          }
        }
      },
      {
        title: "Verify Extrusion Die",
        desc: "Switch to 'Extrusion Die View' to simulate the physical profile. Verify the bounding CCD limits (must stay green, under 180mm) before manufacturing.",
        elementId: "btn-toggle-view-mode",
        setup: () => {
          const toggleBtn = document.getElementById('btn-toggle-view-mode');
          if (state.viewMode !== 'die-simulation' && toggleBtn) {
            state.viewMode = 'die-simulation';
            const btnText = toggleBtn.querySelector('span');
            const btnIcon = toggleBtn.querySelector('i');
            if (btnText) btnText.textContent = 'Elevation View';
            if (btnIcon) btnIcon.setAttribute('data-lucide', 'layout');
            lucide.createIcons();
          }
          const btn2d = document.getElementById('btn-canvas-2d');
          if (btn2d) {
            btn2d.click();
          }
        }
      },
      {
        title: "Inspect in 3D Mode",
        desc: "Toggle to the '3D' canvas view to inspect the final solid geometry. Drag your mouse to rotate 360 degrees, or click 'Auto Rotate' to spin automatically.",
        elementId: "btn-canvas-3d",
        setup: () => {
          const btn3d = document.getElementById('btn-canvas-3d');
          if (btn3d) {
            btn3d.click();
          }
        }
      },
      {
        title: "Slice & 3D Print",
        desc: "Ready to manufacture? Switch to the 'Printer Simulator' tab in the header. AeroPrint will automatically slice your design and start the simulation!",
        elementId: "nav-simulator-btn",
        setup: () => {}
      }
    ];

    this.bindEvents();
  }

  bindEvents() {
    const btnStart = document.getElementById('btn-start-wizard');
    const btnClose = document.getElementById('btn-close-wizard');
    const btnPrev = document.getElementById('btn-wizard-prev');
    const btnNext = document.getElementById('btn-wizard-next');

    if (btnStart) btnStart.addEventListener('click', () => this.start());
    if (btnClose) btnClose.addEventListener('click', () => this.stop());
    if (btnPrev) btnPrev.addEventListener('click', () => this.prev());
    if (btnNext) btnNext.addEventListener('click', () => this.next());
  }

  start() {
    this.currentStep = 0;
    const card = document.getElementById('guided-wizard-card');
    if (card) card.style.display = 'flex';
    this.showStep();
    this.app.logToConsole("Interactive Guide Tour started.");
  }

  stop() {
    const card = document.getElementById('guided-wizard-card');
    if (card) card.style.display = 'none';
    this.clearHighlight();
    this.app.logToConsole("Interactive Guide Tour closed.");
  }

  prev() {
    if (this.currentStep > 0) {
      this.currentStep--;
      this.showStep();
    }
  }

  next() {
    if (this.currentStep < this.steps.length - 1) {
      this.currentStep++;
      this.showStep();
    } else {
      this.stop();
    }
  }

  showStep() {
    const step = this.steps[this.currentStep];
    
    // Execute step setup (changing views, etc.)
    step.setup();

    // Force application redrafts
    this.app.updateAll();

    // Update UI Content
    document.getElementById('wizard-step-num').textContent = this.currentStep + 1;
    document.getElementById('wizard-step-title').textContent = step.title;
    document.getElementById('wizard-step-desc').textContent = step.desc;

    // Update Dots
    const dots = document.querySelectorAll('#guided-wizard-card .dot');
    dots.forEach((dot, idx) => {
      if (idx === this.currentStep) {
        dot.classList.add('active');
      } else {
        dot.classList.remove('active');
      }
    });

    // Update Button Labels
    const btnPrev = document.getElementById('btn-wizard-prev');
    const btnNext = document.getElementById('btn-wizard-next');
    if (btnPrev) btnPrev.disabled = (this.currentStep === 0);
    if (btnNext) btnNext.textContent = (this.currentStep === this.steps.length - 1) ? "Finish" : "Next";

    // Highlight active element
    this.clearHighlight();
    const element = document.getElementById(step.elementId);
    if (element) {
      element.classList.add('wizard-highlight');
      this.activeHighlightElement = element;
      // Scroll into view if needed
      element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  clearHighlight() {
    if (this.activeHighlightElement) {
      this.activeHighlightElement.classList.remove('wizard-highlight');
      this.activeHighlightElement = null;
    }
  }
}
