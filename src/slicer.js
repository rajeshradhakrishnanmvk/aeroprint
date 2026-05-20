// Client-Side 3D Slicer & Path Generator
export class Slicer {
  static slice(state) {
    const scale = 0.1; // 1:10 scale to fit model on 220x220mm printer bed
    
    // Model dimensions scaled to bed
    const w = state.width * scale;
    const h = state.height * scale;
    const d = state.depth * scale;
    const f = state.frameWidth * scale;
    const m = state.mullionWidth * scale;
    
    const bedX = 220;
    const bedY = 220;
    
    // Center alignment on bed
    const x0 = (bedX - w) / 2;
    const y0 = (bedY - h) / 2;
    
    const layerHeight = parseFloat(state.layerHeight);
    const totalLayers = Math.max(5, Math.round(d / layerHeight));
    
    const nozzleWidth = 0.4;
    const infillDensity = state.infillDensity / 100;
    
    const layers = [];
    let gcode = [];
    
    // Header G-code
    gcode.push("; AeroPrint Slicer v1.0 G-code");
    gcode.push(`; Model: ${state.template}`);
    gcode.push(`; Dimensions: ${state.width}x${state.height}x${state.depth} mm`);
    gcode.push(`; Layer Height: ${layerHeight} mm`);
    gcode.push(`; Infill: ${state.infillPattern} @ ${state.infillDensity}%`);
    gcode.push("G90 ; Absolute positioning");
    gcode.push("M83 ; Extruder relative mode");
    gcode.push(`M140 S${state.filamentMaterial === 'pla' ? 60 : 100} ; Heat bed`);
    gcode.push(`M104 S${state.filamentMaterial === 'pla' ? 205 : 240} ; Heat nozzle`);
    gcode.push("G28 ; Home axes");
    gcode.push("G1 Z5 F3000 ; Lift nozzle");
    gcode.push(`M190 S${state.filamentMaterial === 'pla' ? 60 : 100} ; Wait bed temp`);
    gcode.push(`M109 S${state.filamentMaterial === 'pla' ? 205 : 240} ; Wait nozzle temp`);
    
    let totalExtrudedVol = 0; // mm^3
    let curX = 0, curY = 0, curZ = 0;
    
    // Track nozzle position across layers to prevent travel line artifacts
    let nozzleX = 110;
    let nozzleY = 110;
    
    // Slicing layer-by-layer
    for (let layerIdx = 0; layerIdx < totalLayers; layerIdx++) {
      const z = (layerIdx + 1) * layerHeight;
      gcode.push(`\n; LAYER_CHANGE Z=${z.toFixed(2)}`);
      gcode.push(`; LAYER:${layerIdx}`);
      
      const layerLines = {
        outer: [], // Outer perimeters (orange)
        inner: [], // Inner perimeters (yellow)
        infill: [], // Infill grid/gyroid (pink)
        travel: []  // Travel moves (blue)
      };
      
      // Calculate cross-sections for this layer
      // For standard windows, it's uniform. For doors, panels vary by Z.
      const shapes = this.getLayerCrossSections(state, x0, y0, w, h, f, m, z, d, scale);
      
      // For each solid shape in this layer, generate perimeters and infill
      shapes.forEach(shape => {
        if (shape.w <= nozzleWidth || shape.h <= nozzleWidth) return;
        
        // --- 1. Outer Perimeter ---
        const outerLines = this.generateRectPerimeter(shape.x, shape.y, shape.w, shape.h);
        layerLines.outer.push(...outerLines);
        
        // --- 2. Inner Perimeter (offset inset by nozzleWidth) ---
        if (shape.w > nozzleWidth * 2.5 && shape.h > nozzleWidth * 2.5) {
          const innerLines = this.generateRectPerimeter(
            shape.x + nozzleWidth,
            shape.y + nozzleWidth,
            shape.w - nozzleWidth * 2,
            shape.h - nozzleWidth * 2
          );
          layerLines.inner.push(...innerLines);
          
          // --- 3. Infill (if density > 0) ---
          if (infillDensity > 0.02) {
            const infillArea = {
              x: shape.x + nozzleWidth * 2,
              y: shape.y + nozzleWidth * 2,
              w: shape.w - nozzleWidth * 4,
              h: shape.h - nozzleWidth * 4
            };
            if (infillArea.w > 0 && infillArea.h > 0) {
              const infillLines = this.generateInfill(infillArea, state.infillPattern, infillDensity, z, layerIdx);
              layerLines.infill.push(...infillLines);
            }
          }
        } else {
          // If shape is thin, just infill it as a solid center line
          const cx = shape.x + shape.w / 2;
          const cy = shape.y + shape.h / 2;
          if (shape.w > shape.h) {
            layerLines.infill.push({ x1: shape.x, y1: cy, x2: shape.x + shape.w, y2: cy });
          } else {
            layerLines.infill.push({ x1: cx, y1: shape.y, x2: cx, y2: shape.y + shape.h });
          }
        }
      });
      
      // Translate raw segments to ordered print path with travel moves and G-code
      const orderedLines = this.optimizeAndGcode(layerLines, z, gcode, state.printSpeed, layerHeight, nozzleWidth, nozzleX, nozzleY);
      totalExtrudedVol += orderedLines.extrusionVol;
      
      // Update nozzle position tracking
      nozzleX = orderedLines.finalNozzleX;
      nozzleY = orderedLines.finalNozzleY;
      
      layers.push({
        z: z,
        outer: orderedLines.outer,
        inner: orderedLines.inner,
        infill: orderedLines.infill,
        travel: orderedLines.travel
      });
    }
    
    // Footer G-code
    gcode.push("\n; End G-code");
    gcode.push("G1 E-2 F2400 ; Retract");
    gcode.push("G1 Z20 F3000 ; Lift nozzle");
    gcode.push("G28 X0 Y0 ; Home X/Y");
    gcode.push("M104 S0 ; Turn off nozzle");
    gcode.push("M140 S0 ; Turn off bed");
    gcode.push("M84 ; Disable motors");
    
    // Filament Calculations
    const filamentDia = 1.75;
    const filamentArea = Math.PI * Math.pow(filamentDia / 2, 2); // mm^2
    const filamentLength = totalExtrudedVol / filamentArea; // mm
    const filamentLengthM = filamentLength / 1000; // meters
    
    // Density in g/cm^3
    let density = 1.24; // PLA
    if (state.filamentMaterial === 'abs') density = 1.04;
    else if (state.filamentMaterial === 'petg') density = 1.27;
    else if (state.filamentMaterial === 'tpu') density = 1.20;
    
    // Volume in cm^3 = mm^3 / 1000
    const volumeCm3 = totalExtrudedVol / 1000;
    const weightG = volumeCm3 * density;
    const cost = (weightG / 1000) * parseFloat(state.filamentCost);
    
    // Time Estimate (approximate based on path lengths and speeds)
    let totalLengthExtruded = 0;
    let totalLengthTravel = 0;
    
    layers.forEach(layer => {
      ['outer', 'inner', 'infill'].forEach(type => {
        layer[type].forEach(l => {
          totalLengthExtruded += Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
        });
      });
      layer.travel.forEach(l => {
        totalLengthTravel += Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
      });
    });
    
    const printSpeed = parseFloat(state.printSpeed); // mm/s
    const travelSpeed = 150.0; // mm/s
    
    const printTimeS = (totalLengthExtruded / printSpeed) + (totalLengthTravel / travelSpeed);
    const heatingTimeS = 150.0; // 2.5 min pre-heat constant
    const transitionTimeS = totalLayers * 1.5; // Z-hop and layer change overhead
    
    const totalTimeS = printTimeS + heatingTimeS + transitionTimeS;
    const hours = Math.floor(totalTimeS / 3600);
    const minutes = Math.floor((totalTimeS % 3600) / 60);
    
    return {
      layers,
      gcode: gcode.join('\n'),
      stats: {
        printTime: `${hours}h ${minutes}m`,
        totalLayers,
        filamentLength: `${filamentLengthM.toFixed(2)} m`,
        filamentWeight: `${weightG.toFixed(2)} g`,
        materialCost: `$${cost.toFixed(2)}`,
        gcodeLines: gcode.length
      }
    };
  }

  // Get list of rectangles/polygons printing on layer height z
  static getLayerCrossSections(state, x0, y0, w, h, f, m, z, maxZ, scale) {
    const sections = [];
    
    // Handle standard rectangular windows & slope windows
    if (state.template === 'std-window' || state.template === 'slope-window' || state.template === 'arch-window') {
      // 1. Bottom Frame
      sections.push({ x: x0, y: y0, w: w, h: f });
      
      // 2. Left Jamb Frame
      let leftH = h;
      if (state.template === 'slope-window') leftH = state.leftHeight * scale;
      sections.push({ x: x0, y: y0 + f, w: f, h: leftH - f });
      
      // 3. Right Jamb Frame
      let rightH = h;
      if (state.template === 'slope-window') rightH = state.rightHeight * scale;
      sections.push({ x: x0 + w - f, y: y0 + f, w: f, h: rightH - f });
      
      // 4. Top Frame
      if (state.template === 'std-window') {
        sections.push({ x: x0 + f, y: y0 + h - f, w: w - f * 2, h: f });
      } else if (state.template === 'slope-window') {
        // Top frame runs along the slope, represented as stair-step rectangles for vertical Z
        // In our simplified 2D slicing flat, the window is printed flat on the bed, so the slope runs in the XY plane.
        // Left side is at y0 + leftH, right side is at y0 + rightH.
        // We draw the sloped frame: dividing it into short horizontal segments or a unified sloped bounding box.
        // Let's do a sequence of segments connecting left top to right top.
        const numSegments = 12;
        const segW = (w - f*2) / numSegments;
        const slope = (rightH - leftH) / w;
        for (let i = 0; i < numSegments; i++) {
          const sx = x0 + f + i * segW;
          const rxRatio = (sx - x0) / w;
          const sy = y0 + leftH + (rightH - leftH) * rxRatio - f;
          sections.push({ x: sx, y: sy, w: segW, h: f });
        }
      } else if (state.template === 'arch-window') {
        // Arched top frame in XY plane
        // Draw an approximation of the circular arch using 12 small boxes
        const numSegments = 16;
        const segW = (w - f*2) / numSegments;
        const archH = state.archHeight * scale;
        const baseH = h - archH;
        
        const R = (w * w) / (8 * archH) + archH / 2;
        const centerY = y0 + baseH - (R - archH);
        
        for (let i = 0; i < numSegments; i++) {
          const sx = x0 + f + i * segW;
          const localX = sx + segW/2 - (x0 + w/2);
          const localY = Math.sqrt(Math.max(0, R*R - localX*localX)) + centerY;
          sections.push({ x: sx, y: localY - f, w: segW, h: f });
        }
      }
      
      // 5. Mullions / Dividers (only for windows)
      const innerW = w - f * 2;
      let minH = h;
      if (state.template === 'slope-window') minH = Math.min(state.leftHeight, state.rightHeight) * scale;
      if (state.template === 'arch-window') minH = (state.height - state.archHeight) * scale;
      const innerH = minH - f;
      
      // Horizontal dividers
      for (let r = 1; r < state.rows; r++) {
        const my = y0 + f + (innerH * r) / state.rows - m / 2;
        sections.push({ x: x0 + f, y: my, w: innerW, h: m });
      }
      
      // Vertical dividers
      for (let c = 1; c < state.cols; c++) {
        const mx = x0 + f + (innerW * c) / state.cols - m / 2;
        sections.push({ x: mx, y: y0 + f, w: m, h: innerH });
      }
      
      // Sunburst dividers for arch window (only in the arch section)
      if (state.template === 'arch-window' && state.cols > 1) {
        const archH = state.archHeight * scale;
        const baseH = h - archH;
        const R = (w * w) / (8 * archH) + archH / 2;
        const centerY = y0 + baseH - (R - archH);
        const centerX = x0 + w/2;
        
        for (let i = 1; i < state.cols; i++) {
          const angleRad = Math.PI + (i * Math.PI) / state.cols;
          const xOuter = centerX + R * Math.cos(angleRad);
          const yOuter = centerY + R * Math.sin(angleRad);
          
          // Draw small stepped dots representing the line radial path
          const steps = 10;
          const sx = centerX;
          const sy = centerY - (R - archH) + f;
          for (let s = 1; s < steps; s++) {
            const px = sx + (xOuter - sx) * (s / steps);
            const py = sy + (Math.min(yOuter, y0 + baseH) - sy) * (s / steps);
            sections.push({ x: px - m/2, y: py - m/2, w: m, h: m });
          }
        }
      }
    }
    
    // Doors: Leaf panels and frames
    else if (state.template === 'std-door') {
      // Standard Door casing (Left, Right, Top)
      sections.push({ x: x0, y: y0 + f, w: f, h: h - f }); // Left
      sections.push({ x: x0 + w - f, y: y0 + f, w: f, h: h - f }); // Right
      sections.push({ x: x0, y: y0 + h - f, w: w, h: f }); // Top
      
      // Door threshold (very thin plate)
      sections.push({ x: x0, y: y0, w: w, h: f * 0.4 });
      
      // Door Leaf (printed flat).
      // Leaf thickness is thinner than frame (e.g. leaf is 60% of door casing depth).
      // In terms of Z layers: casing runs 0 -> maxZ. Door leaf runs from maxZ*0.18 -> maxZ*0.82
      const leafZStart = maxZ * 0.18;
      const leafZEnd = maxZ * 0.82;
      
      if (z >= leafZStart && z <= leafZEnd) {
        const doorGap = 0.4;
        const leafX = x0 + f + doorGap;
        const leafW = w - f * 2 - doorGap * 2;
        const leafH = h - f - doorGap;
        
        // Instead of drawing the entire massive door slab solid (which wastes filament),
        // we print door styles (borders) and panels.
        // Style borders (left, right, bottom, top of the door leaf)
        const doorF = f * 0.9;
        sections.push({ x: leafX, y: y0 + f, w: doorF, h: leafH }); // Leaf Left style
        sections.push({ x: leafX + leafW - doorF, y: y0 + f, w: doorF, h: leafH }); // Leaf Right style
        sections.push({ x: leafX, y: y0 + f, w: leafW, h: doorF }); // Leaf Bottom style
        sections.push({ x: leafX, y: y0 + f + leafH - doorF, w: leafW, h: doorF }); // Leaf Top style
        
        // Panels division. Panels are even thinner than the leaf frame.
        // In terms of Z layers, panels are present in a narrow band: maxZ*0.35 -> maxZ*0.65
        const panelZStart = maxZ * 0.35;
        const panelZEnd = maxZ * 0.65;
        
        const isPanelLayer = z >= panelZStart && z <= panelZEnd;
        
        const pCols = state.cols;
        const pRows = state.rows;
        const pBorder = f * 0.8;
        const pGap = f * 0.5;
        
        const availW = leafW - pBorder * 2 - pGap * (pCols - 1);
        const availH = leafH - pBorder * 2 - pGap * (pRows - 1);
        const pW = availW / pCols;
        const pH = availH / pRows;
        
        for (let c = 0; c < pCols; c++) {
          for (let r = 0; r < pRows; r++) {
            const px = leafX + pBorder + c * (pW + pGap);
            const py = y0 + f + pBorder + r * (pH + pGap);
            
            if (r === pRows - 1 && state.glassType !== 'glass-none') {
              // Top panel is glass: no filament printed! (left empty for glass assembly)
              continue;
            }
            
            if (isPanelLayer) {
              // Panel solid sheet printed in this center height range
              sections.push({ x: px, y: py, w: pW, h: pH });
            }
          }
        }
      }
    }
    
    else if (state.template === 'sliding-door') {
      // Outer Casing
      sections.push({ x: x0, y: y0, w: f, h: h }); // Left
      sections.push({ x: x0 + w - f, y: y0, w: f, h: h }); // Right
      sections.push({ x: x0, y: y0, w: w, h: f }); // Bottom
      sections.push({ x: x0, y: y0 + h - f, w: w, h: f }); // Top
      
      // Two frames (overlapping front/back track).
      // Left panel in rear Z track (0.15 maxZ -> 0.5 maxZ)
      // Right panel in front Z track (0.5 maxZ -> 0.85 maxZ)
      const panelW = (w - f * 2) / 2 + 2;
      const panelH = h - f * 2;
      const doorF = f * 0.7;
      
      // Left Panel
      if (z >= maxZ * 0.075 && z <= maxZ * 0.525) {
        const lx = x0 + f;
        sections.push({ x: lx, y: y0 + f, w: panelW, h: doorF }); // bottom stile
        sections.push({ x: lx, y: y0 + h - f - doorF, w: panelW, h: doorF }); // top stile
        sections.push({ x: lx, y: y0 + f, w: doorF, h: panelH }); // left rail
        sections.push({ x: lx + panelW - doorF, y: y0 + f, w: doorF, h: panelH }); // right rail
      }
      
      // Right Panel
      if (z >= maxZ * 0.475 && z <= maxZ * 0.925) {
        const rx = x0 + w - f - panelW;
        sections.push({ x: rx, y: y0 + f, w: panelW, h: doorF }); // bottom stile
        sections.push({ x: rx, y: y0 + h - f - doorF, w: panelW, h: doorF }); // top stile
        sections.push({ x: rx, y: y0 + f, w: doorF, h: panelH }); // left rail
        sections.push({ x: rx + panelW - doorF, y: y0 + f, w: doorF, h: panelH }); // right rail
      }
    }
    
    return sections;
  }

  // Generates 4 boundary segments for a rectangle
  static generateRectPerimeter(x, y, w, h) {
    return [
      { x1: x, y1: y, x2: x + w, y2: y },
      { x1: x + w, y1: y, x2: x + w, y2: y + h },
      { x1: x + w, y1: y + h, x2: x, y2: y + h },
      { x1: x, y1: y + h, x2: x, y2: y }
    ];
  }

  // Generates infill lines inside bounding box based on pattern
  static generateInfill(rect, pattern, density, z, layerIdx) {
    const lines = [];
    const spacing = 1.0 / density; // mm spacing between infill lines (e.g. 15% density = 6.6mm spacing)
    
    if (pattern === 'grid' || pattern === 'rectilinear') {
      // Alternating angle per layer for rectilinear (0/90 deg), or double for grid
      const drawH = pattern === 'grid' || (layerIdx % 2 === 0);
      const drawV = pattern === 'grid' || (layerIdx % 2 === 1);
      
      if (drawH) {
        // Horizontal lines
        const startY = Math.ceil(rect.y / spacing) * spacing;
        for (let y = startY; y < rect.y + rect.h; y += spacing) {
          lines.push({ x1: rect.x, y1: y, x2: rect.x + rect.w, y2: y });
        }
      }
      
      if (drawV) {
        // Vertical lines
        const startX = Math.ceil(rect.x / spacing) * spacing;
        for (let x = startX; x < rect.x + rect.w; x += spacing) {
          lines.push({ x1: x, y1: rect.y, x2: x, y2: rect.y + rect.h });
        }
      }
    }
    
    else if (pattern === 'honeycomb') {
      // Draw hex honeycomb cell rows
      const size = spacing * 0.6; // cell radius
      const hSpacing = size * 1.5;
      const vSpacing = size * Math.sqrt(3);
      
      const cols = Math.ceil(rect.w / hSpacing) + 2;
      const rows = Math.ceil(rect.h / vSpacing) + 2;
      
      const startX = Math.floor(rect.x / hSpacing) * hSpacing;
      const startY = Math.floor(rect.y / vSpacing) * vSpacing;
      
      for (let r = -1; r < rows; r++) {
        const cy = startY + r * vSpacing;
        for (let c = -1; c < cols; c++) {
          const cx = startX + c * hSpacing;
          
          // Hexagon vertices
          const offset = (c % 2 === 0) ? 0 : vSpacing / 2;
          const y = cy + offset;
          
          // Add 3 segments of honeycomb cells (avoid drawing twice)
          for (let side = 0; side < 3; side++) {
            const rad1 = (side * Math.PI) / 3;
            const rad2 = ((side + 1) * Math.PI) / 3;
            
            const px1 = cx + size * Math.cos(rad1);
            const py1 = y + size * Math.sin(rad1);
            const px2 = cx + size * Math.cos(rad2);
            const py2 = y + size * Math.sin(rad2);
            
            // Clip to box boundary
            const clipped = this.clipLine({ x1: px1, y1: py1, x2: px2, y2: py2 }, rect);
            if (clipped) lines.push(clipped);
          }
        }
      }
    }
    
    else if (pattern === 'gyroid') {
      // Gyroid wave approximation: sine curves that alternate phase by 90 degrees each layer
      // y = sin(x) + cos(z) etc.
      // We draw 4 wavy vertical lanes inside the bounding box
      const numWaves = Math.max(1, Math.round(rect.w / spacing));
      const waveW = rect.w / numWaves;
      
      const resolution = 16; // segments per wave
      const dx = waveW / resolution;
      
      // Phase shifts by 90 deg (Math.PI/2) per layer
      const phase = (layerIdx * Math.PI) / 2;
      
      for (let wIdx = 0; wIdx < numWaves; wIdx++) {
        const startX = rect.x + wIdx * waveW;
        
        let lx = startX;
        let ly = rect.y + rect.h/2 + (rect.h/2.2) * Math.sin(((lx - rect.x) / rect.w) * Math.PI * 4 + phase);
        
        for (let s = 1; s <= resolution * numWaves; s++) {
          const nx = rect.x + s * dx;
          const ny = rect.y + rect.h/2 + (rect.h/2.2) * Math.sin(((nx - rect.x) / rect.w) * Math.PI * 4 + phase);
          
          const line = { x1: lx, y1: ly, x2: nx, y2: ny };
          const clipped = this.clipLine(line, rect);
          if (clipped) lines.push(clipped);
          
          lx = nx;
          ly = ny;
        }
      }
    }
    
    return lines;
  }

  // Clip lines to bounding box (Cohen-Sutherland simple check/clamp)
  static clipLine(l, rect) {
    const minX = rect.x;
    const maxX = rect.x + rect.w;
    const minY = rect.y;
    const maxY = rect.y + rect.h;
    
    // Simple clamp intersection helper
    let x1 = Math.max(minX, Math.min(maxX, l.x1));
    let y1 = Math.max(minY, Math.min(maxY, l.y1));
    let x2 = Math.max(minX, Math.min(maxX, l.x2));
    let y2 = Math.max(minY, Math.min(maxY, l.y2));
    
    // If entire line is out, discard
    if ((l.x1 < minX && l.x2 < minX) || (l.x1 > maxX && l.x2 > maxX) ||
        (l.y1 < minY && l.y2 < minY) || (l.y1 > maxY && l.y2 > maxY)) {
      return null;
    }
    
    return { x1, y1, x2, y2 };
  }

  static optimizeAndGcode(layerLines, z, gcode, printSpeed, layerH, nozzleW, startNozzleX = 110, startNozzleY = 110) {
    const fSpeed = printSpeed * 60; // convert mm/s to mm/min
    const fTravel = 9000; // travel speed 150mm/s
    
    const types = ['outer', 'inner', 'infill'];
    const result = {
      outer: [],
      inner: [],
      infill: [],
      travel: [],
      extrusionVol: 0
    };
    
    let lastX = startNozzleX;
    let lastY = startNozzleY;
    
    types.forEach(type => {
      let segments = [...layerLines[type]];
      if (segments.length === 0) return;
      
      gcode.push(`; TYPE: ${type.toUpperCase()}`);
      
      while (segments.length > 0) {
        // Find nearest segment start point
        let minD = Infinity;
        let index = -1;
        let flip = false;
        
        for (let i = 0; i < segments.length; i++) {
          const s = segments[i];
          const dNormal = Math.hypot(s.x1 - lastX, s.y1 - lastY);
          const dFlipped = Math.hypot(s.x2 - lastX, s.y2 - lastY);
          
          if (dNormal < minD) {
            minD = dNormal;
            index = i;
            flip = false;
          }
          if (dFlipped < minD) {
            minD = dFlipped;
            index = i;
            flip = true;
          }
        }
        
        const seg = segments.splice(index, 1)[0];
        const p1 = flip ? { x: seg.x2, y: seg.y2 } : { x: seg.x1, y: seg.y1 };
        const p2 = flip ? { x: seg.x1, y: seg.y1 } : { x: seg.x2, y: seg.y2 };
        
        // Travel move if not at nozzle position
        if (minD > 0.05) {
          gcode.push(`G0 F${fTravel} X${p1.x.toFixed(3)} Y${p1.y.toFixed(3)} Z${z.toFixed(3)}`);
          result.travel.push({ x1: lastX, y1: lastY, x2: p1.x, y2: p1.y });
        }
        
        // Print move with extrusion calculation
        // Vol = segment length * nozzleWidth * layerHeight
        const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const vol = len * nozzleW * layerH;
        result.extrusionVol += vol;
        
        // Filament length raw E = Vol / Area_1.75 = Vol / 2.405
        const E = vol / 2.405; 
        
        gcode.push(`G1 F${fSpeed} X${p2.x.toFixed(3)} Y${p2.y.toFixed(3)} E${E.toFixed(4)}`);
        
        const finalSeg = { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
        result[type].push(finalSeg);
        
        lastX = p2.x;
        lastY = p2.y;
      }
    });
    
    result.finalNozzleX = lastX;
    result.finalNozzleY = lastY;
    
    return result;
  }
}
