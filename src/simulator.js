import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export class Simulator {
  constructor(containerElement, onProgressCallback, onLogCallback, onAudioPitchCallback) {
    this.container = containerElement;
    this.onProgress = onProgressCallback;
    this.onLog = onLogCallback;
    this.onAudioPitch = onAudioPitchCallback;
    
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    
    // Printer component meshes
    this.printerGroup = null;
    this.nozzleMesh = null;
    this.bedMesh = null;
    this.gantryMesh = null;
    this.glowLight = null;
    
    // Print Job State
    this.slicedJob = null;
    this.filamentColor = 0xff3e3e;
    this.printGroup = null; // Group for printed lines
    
    // Playback state
    this.isPrinting = false;
    this.isPaused = false;
    this.isPlaying = false;
    this.currentGcodeIdx = 0;
    this.commands = [];
    
    // Temperatures & Heating
    this.isHeating = false;
    this.extruderTemp = 25;
    this.bedTemp = 25;
    this.targetExtruderTemp = 205;
    this.targetBedTemp = 60;
    
    // Active simulation params
    this.nozzlePos = new THREE.Vector3(110, 110, 5); // home position
    this.speedMultiplier = 5; // default 5x
    
    // Layer visualization structures
    this.layerLineMeshes = []; // Three.LineSegments for each layer
    this.activeLayerIdx = 0;
    
    this.clippingPlane = null;
    this.clippedSolidMesh = null;
    
    this.initThree();
    this.build3DPrinter();
    this.animate();
    
    window.addEventListener('resize', this.onWindowResize.bind(this));
  }

  initThree() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07080c);
    
    this.camera = new THREE.PerspectiveCamera(45, this.container.clientWidth / this.container.clientHeight, 1, 5000);
    this.camera.position.set(0, 200, 320); // Focus on build plate
    
    this.renderer = new THREE.WebGLRenderer({ antialias: true, localClippingEnabled: true });
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.container.appendChild(this.renderer.domElement);
    
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05; // Don't look under bed
    this.controls.target.set(0, 20, 0); // Focus middle height of bed
    this.controls.update();
    
    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.25);
    this.scene.add(ambient);
    
    // Top light simulating printer overhead LED bar
    const overheadLED = new THREE.DirectionalLight(0xffffff, 0.7);
    overheadLED.position.set(0, 300, 50);
    overheadLED.castShadow = true;
    overheadLED.shadow.mapSize.width = 1024;
    overheadLED.shadow.mapSize.height = 1024;
    this.scene.add(overheadLED);
    
    // Studio spot lights
    const spot1 = new THREE.SpotLight(0x3b82f6, 1.5, 600, Math.PI/4, 0.5, 1);
    spot1.position.set(-200, 300, 200);
    this.scene.add(spot1);
    
    this.printerGroup = new THREE.Group();
    this.scene.add(this.printerGroup);
    
    this.printGroup = new THREE.Group();
    this.scene.add(this.printGroup);
  }

  // BUILD 3D PRINTER PARTS
  build3DPrinter() {
    // 1. Heated Bed (Static in this view, centered at X=0, Y=0, Z=0)
    const bedGeom = new THREE.BoxGeometry(230, 6, 230);
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x1f2937, // dark textured metal sheet
      roughness: 0.8,
      metalness: 0.2
    });
    this.bedMesh = new THREE.Mesh(bedGeom, bedMat);
    this.bedMesh.position.y = -3; // bed surface is Y=0
    this.bedMesh.receiveShadow = true;
    this.printerGroup.add(this.bedMesh);
    
    // Bed Grid lines
    const bedGrid = new THREE.GridHelper(220, 22, 0x3b82f6, 0x1e293b);
    bedGrid.position.y = 0.1;
    this.printerGroup.add(bedGrid);
    
    // Bed Heating Element under plate (orange glow ring)
    const heaterGeom = new THREE.BoxGeometry(210, 2, 210);
    this.heaterMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      emissive: 0x18181b,
      roughness: 0.5
    });
    const heater = new THREE.Mesh(heaterGeom, this.heaterMat);
    heater.position.y = -7;
    this.printerGroup.add(heater);
    
    // 2. Vertical Frame Rails (Left, Right, Top)
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.9,
      roughness: 0.2
    });
    
    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(20, 320, 20), railMat);
    leftRail.position.set(-135, 160, 0);
    leftRail.castShadow = true;
    
    const rightRail = new THREE.Mesh(new THREE.BoxGeometry(20, 320, 20), railMat);
    rightRail.position.set(135, 160, 0);
    rightRail.castShadow = true;
    
    const topCrossBar = new THREE.Mesh(new THREE.BoxGeometry(290, 15, 20), railMat);
    topCrossBar.position.set(0, 320, 0);
    topCrossBar.castShadow = true;
    
    this.printerGroup.add(leftRail, rightRail, topCrossBar);
    
    // Z Lead Screws
    const screwGeom = new THREE.CylinderGeometry(4, 4, 310, 8);
    const screwMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.95, roughness: 0.1 });
    const screwL = new THREE.Mesh(screwGeom, screwMat);
    screwL.position.set(-120, 155, -15);
    const screwR = new THREE.Mesh(screwGeom, screwMat);
    screwR.position.set(120, 155, -15);
    this.printerGroup.add(screwL, screwR);
    
    // 3. X-Axis Gantry Bar (moves up/down in Y, which is Z-axis of printer)
    this.gantryMesh = new THREE.Mesh(new THREE.BoxGeometry(270, 15, 25), railMat);
    this.gantryMesh.position.set(0, 5, 0); // starts at height Y = 5
    this.gantryMesh.castShadow = true;
    this.printerGroup.add(this.gantryMesh);
    
    // 4. Extruder Print Head Carriage
    const carriageGroup = new THREE.Group();
    
    // Extruder shell
    const bodyGeom = new THREE.BoxGeometry(36, 36, 36);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    body.position.set(0, 18, 0);
    body.castShadow = true;
    carriageGroup.add(body);
    
    // Cooling fans on sides
    const fanGeom = new THREE.CylinderGeometry(10, 10, 8, 8);
    fanGeom.rotateX(Math.PI/2);
    const fanMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
    const fanL = new THREE.Mesh(fanGeom, fanMat);
    fanL.position.set(-20, 18, 0);
    const fanR = new THREE.Mesh(fanGeom, fanMat);
    fanR.position.set(20, 18, 0);
    carriageGroup.add(fanL, fanR);
    
    // Brass Nozzle
    const nozzleCone = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 6, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.9, roughness: 0.1 })
    );
    nozzleCone.position.set(0, -4, 0);
    nozzleCone.castShadow = true;
    carriageGroup.add(nozzleCone);
    
    // Heat Block Glow indicator
    this.nozzleGlowMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const glowRing = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 4, 8), this.nozzleGlowMat);
    glowRing.position.set(0, 2, 0);
    carriageGroup.add(glowRing);
    
    // LED guide light (shines onto print bed directly under nozzle)
    this.glowLight = new THREE.SpotLight(0xffffff, 0.0, 60, Math.PI/6, 0.4, 1);
    this.glowLight.position.set(0, -4, 0);
    this.glowLight.target = new THREE.Object3D();
    this.glowLight.target.position.set(0, -20, 0);
    carriageGroup.add(this.glowLight);
    carriageGroup.add(this.glowLight.target);
    
    this.nozzleMesh = carriageGroup;
    this.printerGroup.add(this.nozzleMesh);
  }

  // LOAD PRINT JOB PATHS AND CLIPPED SOLID MODEL
  loadJob(slicedJob, state, solidMeshGenerator) {
    this.slicedJob = slicedJob;
    this.state = state;
    this.filamentColor = new THREE.Color(state.filamentColor);
    
    this.resetSimulation();
    
    // Parse G-code commands into arrays
    this.commands = [];
    const rawLines = slicedJob.gcode.split('\n');
    
    let curZ = 0.2;
    rawLines.forEach(line => {
      if (line.startsWith(';')) return; // ignore comments
      
      const tokens = line.trim().split(/\s+/);
      if (tokens.length === 0) return;
      
      const cmd = tokens[0];
      if (cmd === 'G0' || cmd === 'G1') {
        const params = { cmd };
        tokens.slice(1).forEach(tok => {
          const letter = tok[0];
          const val = parseFloat(tok.slice(1));
          params[letter] = val;
        });
        
        if (params.Z !== undefined) curZ = params.Z;
        params.currentZ = curZ;
        this.commands.push(params);
      }
    });
    
    // Pre-create LineSegments for each layer to draw instantly during print
    const totalLayers = slicedJob.layers.length;
    this.layerLineMeshes = new Array(totalLayers);
    
    for (let i = 0; i < totalLayers; i++) {
      const layer = slicedJob.layers[i];
      const geom = new THREE.BufferGeometry();
      
      // We will fill vertices dynamically during simulation
      // Set initial empty buffer
      const posArray = new Float32Array(5000 * 3); // space for 2500 lines max per layer
      geom.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
      geom.setDrawRange(0, 0);
      
      const mat = new THREE.LineBasicMaterial({
        color: this.filamentColor,
        linewidth: 1.5,
        transparent: true,
        opacity: 0.95
      });
      
      const segmentMesh = new THREE.LineSegments(geom, mat);
      this.printGroup.add(segmentMesh);
      
      this.layerLineMeshes[i] = {
        mesh: segmentMesh,
        geom: geom,
        positions: posArray,
        lineCount: 0
      };
    }
    
    // Build solid clipped mesh model of window/door
    // Use the 3D generation logic but scaled and oriented flat on the bed!
    // Bed is X from -110 to 110, Y from -110 to 110. Z is height.
    if (this.clippedSolidMesh) {
      this.clippedSolidMesh.traverse(child => {
        if (child.isMesh) {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
            else child.material.dispose();
          }
        }
      });
      this.scene.remove(this.clippedSolidMesh);
    }
    
    // Clipping Plane (clips everything above current printing Z)
    this.clippingPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.2); // normal pointing down
    
    // Build a temporary group using the same geometries
    const solidGroup = new THREE.Group();
    solidMeshGenerator(solidGroup, state, this.filamentColor);
    
    // Align solid model flat on bed
    // Modeler builds it upright: X horizontal (-W/2 to W/2), Y vertical (0 to H), Z depth (-D/2 to D/2)
    // Slicer prints it flat: Width on X, Height on Y, Depth on Z
    // So we must rotate: Pitch -90 degrees around X-axis
    // And scale down by 10% (0.1)
    solidGroup.rotation.x = -Math.PI / 2;
    solidGroup.scale.set(0.1, 0.1, 0.1);
    
    // Center it on bed (offset matching slicer center)
    // Slicer X starts at x0 = (220 - scaledW)/2. So center is (110 - w_bed/2) + w_bed/2 = 110.
    // ThreeJS bed center is at (0,0). So solid model is already centered at X=0, Y=0 since we rotated it!
    // Wait, let's verify height offset: depth center was Z=0. Extrusion was from -D/2 to D/2.
    // Flat rotation means depth is along Z_3d height. So bottom surface is Y=-D/2. We shift up by D/2 * 0.1 so it rests on bed.
    solidGroup.position.set(0, (state.depth * 0.1) / 2, 0);
    
    // Apply clipping plane to all children meshes in the solid model
    solidGroup.traverse(child => {
      if (child.isMesh) {
        // Create duplicate material with clipping settings
        child.material = new THREE.MeshStandardMaterial({
          color: this.filamentColor,
          roughness: 0.5,
          metalness: 0.1,
          clippingPlanes: [this.clippingPlane],
          clipShadows: true
        });
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    
    this.clippedSolidMesh = solidGroup;
    this.scene.add(this.clippedSolidMesh);
    
    this.onLog(`Loaded print job: ${this.commands.length} instructions, ${totalLayers} layers. Ready.`, 'system');
  }

  // START PRINTING HEAT UP SEQUENCE
  startSimulation() {
    if (!this.slicedJob) return;
    
    this.isPlaying = true;
    this.isPaused = false;
    
    if (this.currentGcodeIdx === 0 && !this.isPrinting) {
      // Start heating phase first
      this.isHeating = true;
      this.isPrinting = false;
      this.extruderTemp = 25;
      this.bedTemp = 25;
      this.onLog("Preheating build plate and nozzle...", "system");
      // Change nozzle glow color to low blue
      this.nozzleGlowMat.color.setHex(0x3b82f6);
      this.heaterMat.emissive.setHex(0x18181b);
    } else {
      this.isHeating = false;
      this.isPrinting = true;
      this.onLog("Resuming printing simulation.", "system");
    }
  }

  pauseSimulation() {
    this.isPlaying = false;
    this.isPaused = true;
    this.isHeating = false;
    this.onLog("Simulation paused.", "warning");
    this.onAudioPitch(0); // stop whirr sound
  }

  resetSimulation() {
    this.isPlaying = false;
    this.isPaused = false;
    this.isPrinting = false;
    this.isHeating = false;
    
    this.currentGcodeIdx = 0;
    this.extruderTemp = 25;
    this.bedTemp = 25;
    
    this.nozzlePos.set(0, 5, 0); // home coordinates
    this.nozzleMesh.position.set(0, 5, 0);
    this.gantryMesh.position.y = 5;
    
    this.glowLight.intensity = 0.0;
    this.nozzleGlowMat.color.setHex(0x000000);
    this.heaterMat.emissive.setHex(0x000000);
    
    this.onAudioPitch(0);
    
    // Clear printed paths
    this.layerLineMeshes.forEach(l => {
      if (l) {
        l.geom.setDrawRange(0, 0);
        l.lineCount = 0;
      }
    });
    
    // Reset clipping plane to bed level
    if (this.clippingPlane) {
      this.clippingPlane.constant = 0;
    }
    
    this.onProgress(0, 0);
  }

  // CORE SIMULATION UPDATE STEP (CALLED ON RAF)
  updateSimulation() {
    if (!this.isPlaying) return;
    
    // --- HEATING PHASE ---
    if (this.isHeating) {
      // Rise extruder and bed temperatures
      const speed = 1.8 * (this.speedMultiplier / 5);
      if (this.bedTemp < this.targetBedTemp) {
        this.bedTemp = Math.min(this.targetBedTemp, this.bedTemp + speed * 0.4);
        // Fade bed heater glow
        const ratio = (this.bedTemp - 25) / (this.targetBedTemp - 25);
        this.heaterMat.emissive.setRGB(ratio * 0.3, 0.0, 0.0);
      }
      
      if (this.extruderTemp < this.targetExtruderTemp) {
        this.extruderTemp = Math.min(this.targetExtruderTemp, this.extruderTemp + speed * 1.5);
        // Fade nozzle glow from blue to red
        const ratio = (this.extruderTemp - 25) / (this.targetExtruderTemp - 25);
        this.nozzleGlowMat.color.setRGB(ratio, 0.0, (1 - ratio) * 0.8);
      }
      
      // Update UI gauges
      this.updateHeatingUI();
      
      if (this.extruderTemp >= this.targetExtruderTemp && this.bedTemp >= this.targetBedTemp) {
        this.isHeating = false;
        this.isPrinting = true;
        this.glowLight.intensity = 1.0; // Turn on extruder light
        this.glowLight.color.setHex(0xffffff);
        this.onLog("Target temperatures reached. Commencing print job.", "system");
        this.hideHeatingOverlay();
      }
      return;
    }
    
    // --- PRINTING PHASE ---
    if (this.isPrinting) {
      // Execute multiple G-code moves per animation frame to speed up simulation
      const movesPerFrame = this.speedMultiplier;
      let lastMoveZ = 0;
      
      for (let i = 0; i < movesPerFrame; i++) {
        if (this.currentGcodeIdx >= this.commands.length) {
          this.endPrintJob();
          return;
        }
        
        const cmd = this.commands[this.currentGcodeIdx];
        this.executeGcodeMove(cmd);
        lastMoveZ = cmd.currentZ;
        this.currentGcodeIdx++;
      }
      
      // Update clipping plane height based on active printing Z
      if (this.clippingPlane) {
        // Plane is horizontal, constant represents height offset.
        // In Three.js: plane constant d for normal (0, -1, 0) cuts anything where -y + d > 0 -> y < d.
        // So constant is height Y of printing nozzle.
        this.clippingPlane.constant = lastMoveZ;
      }
      
      // Report progress to coordinator
      const pct = Math.round((this.currentGcodeIdx / this.commands.length) * 100);
      this.onProgress(pct, this.activeLayerIdx);
    }
  }

  executeGcodeMove(cmd) {
    // Slicer coords: X_s (0..220), Y_s (0..220), Z_s (0..d)
    // Three.js printer coords:
    // X_3d = X_s - 110
    // Y_3d = Z_s (Height)
    // Z_3d = Y_s - 110 (Depth of bed)
    
    let targetX = this.nozzlePos.x;
    let targetY = this.nozzlePos.y;
    let targetZ = this.nozzlePos.z;
    
    if (cmd.X !== undefined) targetX = cmd.X - 110;
    if (cmd.Y !== undefined) targetY = cmd.Y - 110;
    if (cmd.Z !== undefined) targetZ = cmd.Z; // layer height
    
    const startPos = this.nozzlePos.clone();
    const endPos = new THREE.Vector3(targetX, targetZ, targetY); // note mapping: Y_3d is Z_s, Z_3d is Y_s
    
    // Move extruder carriage and gantry meshes
    this.nozzleMesh.position.set(endPos.x, endPos.y, endPos.z);
    this.gantryMesh.position.y = endPos.y; // X horizontal gantry rails move up/down
    
    this.nozzlePos.copy(endPos);
    
    // If extruding (G1 with E > 0)
    if (cmd.cmd === 'G1' && cmd.E > 0) {
      // Print Segment: append vertices to layer's buffer geometry
      const layerIdx = Math.min(this.layerLineMeshes.length - 1, Math.round(cmd.currentZ / parseFloat(this.state.layerHeight)) - 1);
      
      if (layerIdx >= 0) {
        this.activeLayerIdx = layerIdx;
        const lMesh = this.layerLineMeshes[layerIdx];
        
        if (lMesh && lMesh.lineCount < 2400) {
          const idx = lMesh.lineCount * 6; // 6 floats per line segment (x1,y1,z1, x2,y2,z2)
          
          lMesh.positions[idx] = startPos.x;
          lMesh.positions[idx+1] = startPos.y;
          lMesh.positions[idx+2] = startPos.z;
          
          lMesh.positions[idx+3] = endPos.x;
          lMesh.positions[idx+4] = endPos.y;
          lMesh.positions[idx+5] = endPos.z;
          
          lMesh.lineCount++;
          lMesh.geom.getAttribute('position').needsUpdate = true;
          lMesh.geom.setDrawRange(0, lMesh.lineCount * 2);
        }
      }
      
      // Calculate travel speed to modulate stepper motor audio pitch whir
      const dist = startPos.distanceTo(endPos);
      const pitch = Math.min(1.0, dist * 0.12 * (this.speedMultiplier / 5));
      this.onAudioPitch(pitch);
      
      // Output coordinates to console
      if (this.currentGcodeIdx % 45 === 0) {
        this.onLog(`G1 X${(endPos.x+110).toFixed(2)} Y${(endPos.z+110).toFixed(2)} Z${endPos.y.toFixed(2)} E${cmd.E.toFixed(3)}`, 'gcode');
      }
    } else {
      // Travel move (G0 or G1 with E <= 0)
      this.onAudioPitch(0.15); // soft low-frequency rumble for travel
    }
  }

  endPrintJob() {
    this.isPlaying = false;
    this.isPrinting = false;
    
    this.glowLight.intensity = 0.0;
    this.nozzleGlowMat.color.setHex(0x000000);
    this.heaterMat.emissive.setHex(0x000000);
    this.onAudioPitch(0);
    
    // Lift nozzle slightly at the end
    this.nozzleMesh.position.y += 15;
    
    this.onProgress(100, this.layerLineMeshes.length);
    this.onLog("Print job completed successfully!", "system");
  }

  updateHeatingUI() {
    const extFill = document.getElementById('temp-extruder-fill');
    const extNums = document.getElementById('temp-extruder-nums');
    const bedFill = document.getElementById('temp-bed-fill');
    const bedNums = document.getElementById('temp-bed-nums');
    
    if (extFill && extNums) {
      const extRatio = (this.extruderTemp - 25) / (this.targetExtruderTemp - 25);
      extFill.style.width = `${Math.round(extRatio * 100)}%`;
      extNums.textContent = `${Math.round(this.extruderTemp)}°C / ${this.targetExtruderTemp}°C`;
    }
    
    if (bedFill && bedNums) {
      const bedRatio = (this.bedTemp - 25) / (this.targetBedTemp - 25);
      bedFill.style.width = `${Math.round(bedRatio * 100)}%`;
      bedNums.textContent = `${Math.round(this.bedTemp)}°C / ${this.targetBedTemp}°C`;
    }
  }

  hideHeatingOverlay() {
    const overlay = document.getElementById('heating-overlay');
    if (overlay) overlay.style.display = 'none';
  }

  animate() {
    requestAnimationFrame(this.animate.bind(this));
    
    if (this.controls) {
      this.controls.update();
    }
    
    this.updateSimulation();
    
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  onWindowResize() {
    this.camera.aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
  }
}
