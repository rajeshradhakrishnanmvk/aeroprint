import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export class Modeler {
  constructor(containerElement) {
    this.container = containerElement;
    this.width = this.container.clientWidth || 600;
    this.height = this.container.clientHeight || 600;
    
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.modelGroup = null;
    
    this.materials = {};
    this.isWireframe = false;
    
    this.initThree();
    this.createMaterials();
    this.setupLights();
    
    // Window resize handling
    window.addEventListener('resize', this.onWindowResize.bind(this));
  }

  initThree() {
    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0c12); // Sleek dark editor background
    
    // Camera
    this.camera = new THREE.PerspectiveCamera(45, this.width / this.height, 1, 10000);
    this.camera.position.set(0, 500, 1500); // Look slightly down on the model
    
    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(this.width, this.height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    
    this.container.appendChild(this.renderer.domElement);
    
    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.maxPolarAngle = Math.PI / 2 + 0.1; // Don't orbit below ground
    this.controls.minDistance = 200;
    this.controls.maxDistance = 4000;
    
    // Model Group
    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);
    
    // Floor Grid/Bed Helper (design studio floor)
    const gridHelper = new THREE.GridHelper(2000, 20, 0x1f2937, 0x111827);
    gridHelper.position.y = -10; // slightly below 0
    this.scene.add(gridHelper);
    
    // Start Animation Loop
    this.animate();
  }

  // Generate procedural textures to keep the app zero-dependency & extremely premium
  createMaterials() {
    // Procedural Wood Textures
    const mahoganyTexture = this.generateWoodTexture('#4a1504', '#2d0c02');
    const oakTexture = this.generateWoodTexture('#bd8a4a', '#855925');
    
    // Frame materials
    this.materials['wood-dark'] = new THREE.MeshStandardMaterial({
      color: 0x6e2c14,
      map: mahoganyTexture,
      roughness: 0.35,
      metalness: 0.05
    });
    
    this.materials['wood-light'] = new THREE.MeshStandardMaterial({
      color: 0xd69e5c,
      map: oakTexture,
      roughness: 0.4,
      metalness: 0.02
    });
    
    this.materials['metal-dark'] = new THREE.MeshStandardMaterial({
      color: 0x22252a,
      roughness: 0.25,
      metalness: 0.85
    });
    
    this.materials['metal-light'] = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      roughness: 0.2,
      metalness: 0.9
    });
    
    this.materials['pvc-white'] = new THREE.MeshStandardMaterial({
      color: 0xf3f4f6,
      roughness: 0.45,
      metalness: 0.0
    });
    
    // Glass materials
    this.materials['glass-clear'] = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.25,
      roughness: 0.1,
      metalness: 0.1,
      transmission: 0.9,
      ior: 1.5,
      thickness: 5.0
    });
    
    this.materials['glass-frosted'] = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.65,
      roughness: 0.6,
      metalness: 0.05,
      transmission: 0.3,
      ior: 1.3
    });
    
    this.materials['glass-tinted'] = new THREE.MeshPhysicalMaterial({
      color: 0x78350f, // Amber/Bronze tint
      transparent: true,
      opacity: 0.35,
      roughness: 0.08,
      metalness: 0.15,
      transmission: 0.85,
      ior: 1.52
    });
    
    // Hardware (Handles)
    this.materials['hardware-gold'] = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.95,
      roughness: 0.15
    });
    
    this.materials['hardware-silver'] = new THREE.MeshStandardMaterial({
      color: 0xe5e7eb,
      metalness: 0.95,
      roughness: 0.1
    });
  }

  generateWoodTexture(colorBase, colorGrain) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    
    ctx.fillStyle = colorBase;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.strokeStyle = colorGrain;
    ctx.lineWidth = 1.5;
    
    for (let i = 0; i < 45; i++) {
      ctx.beginPath();
      let x = Math.random() * canvas.width;
      ctx.moveTo(x, 0);
      for (let y = 0; y <= canvas.height; y += 20) {
        x += Math.sin(y / 60 + i) * 1.5 + (Math.random() - 0.5) * 1.2;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 2);
    return texture;
  }

  setupLights() {
    // Ambient Light
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    this.scene.add(ambientLight);
    
    // Key Light (Directional with shadow)
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.8);
    keyLight.position.set(500, 1000, 750);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.bias = -0.0001;
    this.scene.add(keyLight);
    
    // Fill Light (Directional, softer, no shadow)
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
    fillLight.position.set(-600, 300, 600);
    this.scene.add(fillLight);
    
    // Rim Light (Backlight)
    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.35);
    rimLight.position.set(0, 400, -800);
    this.scene.add(rimLight);
  }

  resetCamera() {
    this.camera.position.set(0, 500, 1500);
    this.controls.target.set(0, 400, 0);
    this.controls.update();
  }

  toggleWireframe() {
    this.isWireframe = !this.isWireframe;
    this.modelGroup.traverse(child => {
      if (child.isMesh && child.material) {
        // Handle materials array
        if (Array.isArray(child.material)) {
          child.material.forEach(m => m.wireframe = this.isWireframe);
        } else {
          child.material.wireframe = this.isWireframe;
        }
      }
    });
  }

  update3D(state) {
    // Clear previous model elements
    this.modelGroup.traverse(child => {
      if (child.isMesh && child.geometry) {
        child.geometry.dispose();
      }
    });
    while (this.modelGroup.children.length > 0) {
      const child = this.modelGroup.children[0];
      this.modelGroup.remove(child);
    }
    
    const matFrame = this.materials[state.material] || this.materials['wood-dark'];
    const matGlass = this.materials[state.glassType] || this.materials['glass-clear'];
    const matHardware = state.material.includes('dark') || state.material.includes('metal') ? this.materials['hardware-silver'] : this.materials['hardware-gold'];
    
    // Apply global wireframe state to materials
    Object.values(this.materials).forEach(m => m.wireframe = this.isWireframe);
    
    if (this.controls) {
      this.controls.autoRotate = !!state.autoRotate;
    }
    
    if (state.viewMode === 'die-simulation') {
      this.build3DExtrusion(state, matFrame);
      this.modelGroup.position.set(0, 0, 0);
      this.controls.target.set(0, 0, 0);
    } else {
      // Draw 3D elements based on archetype
      switch (state.template) {
        case 'std-window':
          this.buildStandardWindow(state, matFrame, matGlass);
          break;
        case 'arch-window':
          this.buildArchedWindow(state, matFrame, matGlass);
          break;
        case 'slope-window':
          this.buildSlopedWindow(state, matFrame, matGlass);
          break;
        case 'std-door':
          this.buildStandardDoor(state, matFrame, matGlass, matHardware);
          break;
        case 'sliding-door':
          this.buildSlidingDoor(state, matFrame, matGlass, matHardware);
          break;
      }
      this.modelGroup.position.set(0, 0, 0);
      this.controls.target.set(0, state.height / 2, 0);
    }
  }

  // BUILD 3D EXTRUSION PROFILE BAR
  build3DExtrusion(state, matFrame) {
    const depth = state.depth;
    const frameWidth = state.frameWidth;
    
    const shape = new THREE.Shape();
    
    // Proportional glazing pocket
    const gw = Math.min(24, depth * 0.35);
    const gh = Math.min(20, frameWidth * 0.45);
    
    const dx = depth / 2;
    const dy = frameWidth / 2;
    
    shape.moveTo(-dx, -dy);
    shape.lineTo(dx - gw - dx, -dy);
    shape.lineTo(dx - gw - dx, gh - dy);
    shape.lineTo(dx - dx, gh - dy);
    shape.lineTo(dx - dx, dy);
    shape.lineTo(-dx, dy);
    shape.closePath();
    
    // Define internal chamber holes (with 3mm wall thickness)
    const wall = 3.0;
    
    // Left chamber
    const hole1 = new THREE.Path();
    const lX1 = -dx + wall;
    const lX2 = -dx + depth * 0.35 - wall;
    const lY1 = -dy + wall;
    const lY2 = dy - wall;
    hole1.moveTo(lX1, lY1);
    hole1.lineTo(lX2, lY1);
    hole1.lineTo(lX2, lY2);
    hole1.lineTo(lX1, lY2);
    hole1.closePath();
    shape.holes.push(hole1);
    
    // Center chamber bottom
    const hole2 = new THREE.Path();
    const cX1 = -dx + depth * 0.35 + wall;
    const cX2 = -dx + depth * 0.70 - wall;
    const cY1 = -dy + wall;
    const cY2 = 0 - wall/2;
    hole2.moveTo(cX1, cY1);
    hole2.lineTo(cX2, cY1);
    hole2.lineTo(cX2, cY2);
    hole2.lineTo(cX1, cY2);
    hole2.closePath();
    shape.holes.push(hole2);
    
    // Center chamber top
    const hole3 = new THREE.Path();
    const cY3 = 0 + wall/2;
    const cY4 = dy - wall;
    hole3.moveTo(cX1, cY3);
    hole3.lineTo(cX2, cY3);
    hole3.lineTo(cX2, cY4);
    hole3.lineTo(cX1, cY4);
    hole3.closePath();
    shape.holes.push(hole3);
    
    // Right chamber
    const hole4 = new THREE.Path();
    const rX1 = -dx + depth * 0.70 + wall;
    const rX2 = dx - wall;
    const rY1 = -dy + wall;
    const rY2 = (rX2 < dx - gw) ? dy - wall : gh - dy - wall;
    hole4.moveTo(rX1, rY1);
    hole4.lineTo(rX2, rY1);
    hole4.lineTo(rX2, rY2);
    hole4.lineTo(rX1, rY2);
    hole4.closePath();
    shape.holes.push(hole4);
    
    // Extrude Shape (length 600mm)
    const extrudeSettings = {
      depth: 600,
      bevelEnabled: false
    };
    const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geometry.center(); // Center Z and XY
    
    const mesh = new THREE.Mesh(geometry, matFrame);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.modelGroup.add(mesh);
    
    // Add steel reinforcement inside the center chamber (metal texture)
    const steelW = (cX2 - cX1) - wall * 2;
    const steelH = frameWidth - wall * 4;
    if (steelW > 2 && steelH > 2) {
      const steelGeom = new THREE.BoxGeometry(steelW, steelH, 596);
      const steelMesh = new THREE.Mesh(steelGeom, this.materials['metal-light']);
      steelMesh.position.set((cX1 + cX2) / 2, 0, 0);
      steelMesh.castShadow = true;
      this.modelGroup.add(steelMesh);
    }

    // Add 3D glass pane inside the glazing pocket
    if (state.glassType !== 'glass-none') {
      const glassW = 16;
      const glassH = 120;
      const glassGeom = new THREE.BoxGeometry(glassW, glassH, 600);
      const glassMesh = new THREE.Mesh(glassGeom, this.materials['glass-clear']);
      // Glass is positioned in the pocket centered on (dx - gw/2, gh - dy + glassH/2, 0)
      glassMesh.position.set(dx - gw/2, gh - dy + glassH/2, 0);
      this.modelGroup.add(glassMesh);
    }
  }

  // BUILD 3D STANDARD WINDOW
  buildStandardWindow(state, matFrame, matGlass) {
    const w = state.width;
    const h = state.height;
    const d = state.depth;
    const f = state.frameWidth;
    
    // We create the 4 borders of the outer frame
    // Left & Right posts
    const jL = new THREE.Mesh(new THREE.BoxGeometry(f, h, d), matFrame);
    jL.position.set(-w/2 + f/2, h/2, 0);
    jL.castShadow = true;
    jL.receiveShadow = true;
    
    const jR = new THREE.Mesh(new THREE.BoxGeometry(f, h, d), matFrame);
    jR.position.set(w/2 - f/2, h/2, 0);
    jR.castShadow = true;
    jR.receiveShadow = true;
    
    // Top & Bottom headers
    const jB = new THREE.Mesh(new THREE.BoxGeometry(w - f*2, f, d), matFrame);
    jB.position.set(0, f/2, 0);
    jB.castShadow = true;
    jB.receiveShadow = true;
    
    const jT = new THREE.Mesh(new THREE.BoxGeometry(w - f*2, f, d), matFrame);
    jT.position.set(0, h - f/2, 0);
    jT.castShadow = true;
    jT.receiveShadow = true;
    
    this.modelGroup.add(jL, jR, jB, jT);
    
    // Glass Panes
    if (state.glassType !== 'glass-none') {
      const glassW = w - f * 2;
      const glassH = h - f * 2;
      const glassD = 8; // 8mm glass
      const glass = new THREE.Mesh(new THREE.BoxGeometry(glassW, glassH, glassD), matGlass);
      glass.position.set(0, h/2, 0);
      this.modelGroup.add(glass);
    }
    
    // Mullions Grid
    const mullW = state.mullionWidth;
    const innerW = w - f * 2;
    const innerH = h - f * 2;
    
    // Vertical mullions
    for (let c = 1; c < state.cols; c++) {
      const x = -innerW/2 + (innerW * c) / state.cols;
      const mull = new THREE.Mesh(new THREE.BoxGeometry(mullW, innerH, d * 0.9), matFrame);
      mull.position.set(x, h/2, 0);
      mull.castShadow = true;
      this.modelGroup.add(mull);
    }
    
    // Horizontal mullions
    for (let r = 1; r < state.rows; r++) {
      const y = f + (innerH * r) / state.rows;
      const mull = new THREE.Mesh(new THREE.BoxGeometry(innerW, mullW, d * 0.9), matFrame);
      mull.position.set(0, y, 0);
      mull.castShadow = true;
      this.modelGroup.add(mull);
    }
  }

  // BUILD 3D ARCHED WINDOW
  buildArchedWindow(state, matFrame, matGlass) {
    const w = state.width;
    const h = state.height;
    const d = state.depth;
    const f = state.frameWidth;
    const archH = state.archHeight;
    const baseH = h - archH;
    
    // Math of circular arch peak
    // Let's create an Extruded shape for the entire arched outer frame, subtract an inner glass hole, and extrude!
    const shape = new THREE.Shape();
    
    // Coordinates around center (X = 0, Y = 0 is bottom center)
    const xL = -w/2;
    const xR = w/2;
    const yB = 0;
    const yAS = baseH; // Arch start height
    
    const R = (w * w) / (8 * archH) + archH / 2;
    const centerY = yAS - (R - archH);
    
    shape.moveTo(xL, yB);
    shape.lineTo(xR, yB);
    shape.lineTo(xR, yAS);
    // Draw arc to peak and top left
    // arc(centerX, centerY, radius, startAngle, endAngle, clockwise)
    const startAngle = Math.asin(w / (2 * R));
    shape.absarc(0, centerY, R, startAngle, Math.PI - startAngle, false);
    shape.lineTo(xL, yB);
    
    // Create inner glass hole (inset by frame width f)
    const hole = new THREE.Path();
    const hxL = xL + f;
    const hxR = xR - f;
    const hyB = f;
    const hyAS = baseH;
    
    const hR = Math.max(10, R - f);
    const hcenterY = hyAS - (R - archH); // keep circular center aligned
    
    hole.moveTo(hxL, hyB);
    hole.lineTo(hxL, hyAS);
    
    // Arced part of hole
    const hstartAngle = Math.asin((w - f*2) / (2 * hR));
    hole.absarc(0, hcenterY, hR, Math.PI - hstartAngle, hstartAngle, true);
    
    hole.lineTo(hxR, hyB);
    hole.lineTo(hxL, hyB);
    
    shape.holes.push(hole);
    
    // Extrude outer frame
    const extrudeSettings = {
      depth: d,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 1.5,
      bevelThickness: 1.5
    };
    
    const frameMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, extrudeSettings), matFrame);
    frameMesh.position.z = -d/2; // center depth
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    this.modelGroup.add(frameMesh);
    
    // Glass geometry (extruding the inner hole shape slightly)
    if (state.glassType !== 'glass-none') {
      const glassShape = new THREE.Shape();
      glassShape.moveTo(hxL, hyB);
      glassShape.lineTo(hxR, hyB);
      glassShape.lineTo(hxR, hyAS);
      glassShape.absarc(0, hcenterY, hR, hstartAngle, Math.PI - hstartAngle, false);
      glassShape.lineTo(hxL, hyB);
      
      const glassExtSettings = { depth: 6, bevelEnabled: false };
      const glassMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(glassShape, glassExtSettings), matGlass);
      glassMesh.position.z = -3; // center glass depth
      this.modelGroup.add(glassMesh);
    }
    
    // Draw Straight mullions in rectangular part (below yAS)
    const innerW = w - f*2;
    const innerH = baseH - f;
    const mullW = state.mullionWidth;
    if (innerH > f) {
      // vertical mullions
      for (let c = 1; c < state.cols; c++) {
        const x = -innerW/2 + (innerW * c) / state.cols;
        const mull = new THREE.Mesh(new THREE.BoxGeometry(mullW, innerH, d * 0.8), matFrame);
        mull.position.set(x, f + innerH/2, 0);
        mull.castShadow = true;
        this.modelGroup.add(mull);
      }
      
      // horizontal mullions
      for (let r = 1; r < state.rows; r++) {
        const y = f + (innerH * r) / state.rows;
        const mull = new THREE.Mesh(new THREE.BoxGeometry(innerW, mullW, d * 0.8), matFrame);
        mull.position.set(0, y, 0);
        mull.castShadow = true;
        this.modelGroup.add(mull);
      }
    }
    
    // Sunburst divider spokes in the circular arch part
    const numSpokes = state.cols;
    if (numSpokes > 1) {
      for (let i = 1; i < numSpokes; i++) {
        const angleRad = Math.PI + (i * Math.PI) / numSpokes;
        const xOuter = R * Math.cos(angleRad);
        const yOuter = centerY + R * Math.sin(angleRad);
        
        // Clamp Y to not go below archStart visually
        const yClamped = Math.max(yOuter, yAS);
        
        // Draw cylindrical mullions radiating from circle center
        const startPoint = new THREE.Vector3(0, centerY, 0);
        const endPoint = new THREE.Vector3(xOuter, yClamped, 0);
        const distance = startPoint.distanceTo(endPoint);
        
        const spokeGeom = new THREE.CylinderGeometry(mullW/2, mullW/2, distance - f, 8);
        spokeGeom.rotateX(Math.PI/2);
        
        const spokeMesh = new THREE.Mesh(spokeGeom, matFrame);
        spokeMesh.position.copy(startPoint).add(endPoint).multiplyScalar(0.5); // mid point
        spokeMesh.scale.set(1, 1, d / mullW);
        spokeMesh.lookAt(endPoint);
        spokeMesh.castShadow = true;
        this.modelGroup.add(spokeMesh);
      }
    }
  }

  // BUILD 3D SLOPED WINDOW
  buildSlopedWindow(state, matFrame, matGlass) {
    const w = state.width;
    const h = state.height;
    const d = state.depth;
    const f = state.frameWidth;
    const hL = state.leftHeight;
    const hR = state.rightHeight;
    
    // Create sloped 2D shape, inset for glass, and extrude
    const shape = new THREE.Shape();
    const xL = -w/2;
    const xR = w/2;
    const yB = 0;
    
    shape.moveTo(xL, yB);
    shape.lineTo(xR, yB);
    shape.lineTo(xR, hR);
    shape.lineTo(xL, hL);
    shape.lineTo(xL, yB);
    
    // Inner glass hole path
    // Simple inset coordinate calculation
    const hole = new THREE.Path();
    const hxL = xL + f;
    const hxR = xR - f;
    const hyB = f;
    
    // Math slope
    const slope = (hR - hL) / w;
    const hyL = hL - f + f * slope; // inset offset approximations
    const hyR = hR - f - f * slope;
    
    hole.moveTo(hxL, hyB);
    hole.lineTo(hxR, hyB);
    hole.lineTo(hxR, hyR);
    hole.lineTo(hxL, hyL);
    hole.lineTo(hxL, hyB);
    
    shape.holes.push(hole);
    
    const extrudeSettings = {
      depth: d,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 1.5,
      bevelThickness: 1.5
    };
    
    const frameMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, extrudeSettings), matFrame);
    frameMesh.position.z = -d/2;
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    this.modelGroup.add(frameMesh);
    
    // Glass
    if (state.glassType !== 'glass-none') {
      const glassShape = new THREE.Shape();
      glassShape.moveTo(hxL, hyB);
      glassShape.lineTo(hxR, hyB);
      glassShape.lineTo(hxR, hyR);
      glassShape.lineTo(hxL, hyL);
      glassShape.lineTo(hxL, hyB);
      
      const glassExtSettings = { depth: 6, bevelEnabled: false };
      const glassMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(glassShape, glassExtSettings), matGlass);
      glassMesh.position.z = -3;
      this.modelGroup.add(glassMesh);
    }
    
    // Mullions inside
    const mullW = state.mullionWidth;
    const innerW = w - f * 2;
    const minInnerH = Math.min(hyL, hyR) - f;
    
    // Vertical mullions (clipped to top sloped height at coordinate X)
    for (let c = 1; c < state.cols; c++) {
      const px = -innerW/2 + (innerW * c) / state.cols;
      // Get frame relative X coordinate
      const rx = px + w/2;
      const topY = hL + slope * rx - f;
      
      const mullH = topY - f;
      const mull = new THREE.Mesh(new THREE.BoxGeometry(mullW, mullH, d * 0.8), matFrame);
      mull.position.set(px, f + mullH/2, 0);
      mull.castShadow = true;
      this.modelGroup.add(mull);
    }
    
    // Horizontal mullions
    for (let r = 1; r < state.rows; r++) {
      // Draw grid divisions in the rectangular portion
      const y = f + (minInnerH * r) / state.rows;
      const mull = new THREE.Mesh(new THREE.BoxGeometry(innerW, mullW, d * 0.8), matFrame);
      mull.position.set(0, y, 0);
      mull.castShadow = true;
      this.modelGroup.add(mull);
    }
  }

  // BUILD 3D DOOR
  buildStandardDoor(state, matFrame, matGlass, matHardware) {
    const w = state.width;
    const h = state.height;
    const d = state.depth;
    const f = state.frameWidth;
    
    // 1. Outer Frame (three posts: top, left, right, no bottom floor plate usually, but we draw a thin threshold)
    const postL = new THREE.Mesh(new THREE.BoxGeometry(f, h, d), matFrame);
    postL.position.set(-w/2 + f/2, h/2, 0);
    postL.castShadow = true;
    
    const postR = new THREE.Mesh(new THREE.BoxGeometry(f, h, d), matFrame);
    postR.position.set(w/2 - f/2, h/2, 0);
    postR.castShadow = true;
    
    const postT = new THREE.Mesh(new THREE.BoxGeometry(w - f*2, f, d), matFrame);
    postT.position.set(0, h - f/2, 0);
    postT.castShadow = true;
    
    this.modelGroup.add(postL, postR, postT);
    
    // 2. Door Leaf (a flat slab inset into the frame)
    const doorGap = 4;
    const leafW = w - f * 2 - doorGap * 2;
    const leafH = h - f - doorGap;
    const leafD = d * 0.65; // door leaf is thinner than the casing
    
    const leafGroup = new THREE.Group();
    leafGroup.position.set(0, leafH/2, 0);
    
    const leafBase = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, leafD), matFrame);
    leafBase.castShadow = true;
    leafBase.receiveShadow = true;
    leafGroup.add(leafBase);
    
    // 3. Panels detailing
    const pCols = state.cols;
    const pRows = state.rows;
    const pBorder = 30; // margins
    const pGap = 20; // gap
    const pInsetD = 10; // panel bevel depth
    
    const availW = leafW - pBorder * 2 - pGap * (pCols - 1);
    const availH = leafH - pBorder * 2 - pGap * (pRows - 1);
    
    const pW = availW / pCols;
    const pH = availH / pRows;
    
    for (let c = 0; c < pCols; c++) {
      for (let r = 0; r < pRows; r++) {
        const px = -leafW/2 + pBorder + c * (pW + pGap) + pW/2;
        const py = -leafH/2 + pBorder + r * (pH + pGap) + pH/2;
        
        if (state.glassType !== 'glass-none' && r === pRows - 1) {
          // Glass panel at the top
          const glassPane = new THREE.Mesh(new THREE.BoxGeometry(pW, pH, 8), matGlass);
          glassPane.position.set(px, py, 0);
          leafGroup.add(glassPane);
        } else {
          // Beveled wooden panels (on front and back side)
          // Front panel insert
          const panelF = new THREE.Mesh(new THREE.BoxGeometry(pW - 6, pH - 6, leafD + 4), matFrame);
          panelF.position.set(px, py, 0);
          panelF.scale.set(0.95, 0.95, 0.5);
          panelF.castShadow = true;
          leafGroup.add(panelF);
        }
      }
    }
    
    // 4. Door Handle Hardware
    const handleX = leafW/2 - 25;
    const handleY = 0; // relative to leaf center
    
    const plate = new THREE.Mesh(new THREE.BoxGeometry(20, 120, 4), matHardware);
    plate.position.set(handleX, handleY, leafD/2 + 2);
    leafGroup.add(plate);
    
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 6, 8), matHardware);
    lever.rotateX(Math.PI/2);
    lever.position.set(handleX, handleY + 20, leafD/2 + 7);
    leafGroup.add(lever);
    
    const handleArm = new THREE.Mesh(new THREE.BoxGeometry(10, 50, 6), matHardware);
    handleArm.position.set(handleX - 18, handleY + 20, leafD/2 + 10);
    handleArm.rotateZ(Math.PI/2);
    leafGroup.add(handleArm);
    
    this.modelGroup.add(leafGroup);
  }

  // BUILD 3D SLIDING PATIO DOOR
  buildSlidingDoor(state, matFrame, matGlass, matHardware) {
    const w = state.width;
    const h = state.height;
    const d = state.depth;
    const f = state.frameWidth;
    
    // Casing Frame
    const jL = new THREE.Mesh(new THREE.BoxGeometry(f, h, d), matFrame);
    jL.position.set(-w/2 + f/2, h/2, 0);
    jL.castShadow = true;
    
    const jR = new THREE.Mesh(new THREE.BoxGeometry(f, h, d), matFrame);
    jR.position.set(w/2 - f/2, h/2, 0);
    jR.castShadow = true;
    
    const jB = new THREE.Mesh(new THREE.BoxGeometry(w - f*2, f, d), matFrame);
    jB.position.set(0, f/2, 0);
    jB.receiveShadow = true;
    
    const jT = new THREE.Mesh(new THREE.BoxGeometry(w - f*2, f, d), matFrame);
    jT.position.set(0, h - f/2, 0);
    jT.castShadow = true;
    
    this.modelGroup.add(jL, jR, jB, jT);
    
    // Two large frames (panels)
    const panelW = (w - f * 2) / 2 + 15;
    const panelH = h - f * 2 - 8;
    const panelD = d * 0.45;
    
    // Left panel (placed in rear track)
    const pL = new THREE.Group();
    pL.position.set(-w/2 + f + panelW/2 - 10, h/2, -d * 0.2);
    
    const pLFrame = new THREE.Mesh(new THREE.BoxGeometry(panelW, panelH, panelD), matFrame);
    pLFrame.castShadow = true;
    pL.add(pLFrame);
    
    if (state.glassType !== 'glass-none') {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(panelW - f*2, panelH - f*2, 6), matGlass);
      pL.add(glass);
    }
    
    // Right panel (placed in front track, overlapping slightly)
    const pR = new THREE.Group();
    pR.position.set(w/2 - f - panelW/2 + 10, h/2, d * 0.2);
    
    const pRFrame = new THREE.Mesh(new THREE.BoxGeometry(panelW, panelH, panelD), matFrame);
    pRFrame.castShadow = true;
    pR.add(pRFrame);
    
    if (state.glassType !== 'glass-none') {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(panelW - f*2, panelH - f*2, 6), matGlass);
      pR.add(glass);
    }
    
    // Add modern handle on right sliding panel
    const handle = new THREE.Mesh(new THREE.BoxGeometry(10, 180, 14), matHardware);
    handle.position.set(-panelW/2 + 25, 0, panelD/2 + 7);
    handle.castShadow = true;
    pR.add(handle);
    
    this.modelGroup.add(pL, pR);
  }

  buildSolidMeshFlat(group, state, color) {
    const mat = new THREE.MeshStandardMaterial({
      color: color,
      roughness: 0.5,
      metalness: 0.1
    });
    
    // Temporarily swap modelGroup with the simulator's group
    const originalGroup = this.modelGroup;
    this.modelGroup = group;
    
    // Glass is not printed in FDM, so skip glass meshes for simulator
    const originalGlass = state.glassType;
    state.glassType = 'glass-none';
    
    switch (state.template) {
      case 'std-window':
        this.buildStandardWindow(state, mat, mat);
        break;
      case 'arch-window':
        this.buildArchedWindow(state, mat, mat);
        break;
      case 'slope-window':
        this.buildSlopedWindow(state, mat, mat);
        break;
      case 'std-door':
        this.buildStandardDoor(state, mat, mat, mat);
        break;
      case 'sliding-door':
        this.buildSlidingDoor(state, mat, mat, mat);
        break;
    }
    
    // Restore state
    state.glassType = originalGlass;
    this.modelGroup = originalGroup;
  }

  // Animation ticks
  animate() {
    requestAnimationFrame(this.animate.bind(this));
    
    if (this.controls) {
      this.controls.update();
    }
    
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  onWindowResize() {
    this.width = this.container.clientWidth || 600;
    this.height = this.container.clientHeight || 600;
    
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
  }
}
