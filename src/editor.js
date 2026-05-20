// 2D Drafting Board Editor (SVG based)
export class Editor {
  constructor(svgElement, onChangeCallback) {
    this.svg = svgElement;
    this.onChange = onChangeCallback;
    
    this.modelGroup = this.svg.getElementById('svg-model-group');
    this.annotationsGroup = this.svg.getElementById('svg-annotations-group');
    this.handlesGroup = this.svg.getElementById('svg-handles-group');
    this.viewportGroup = this.svg.getElementById('svg-viewport-group');
    
    this.draggedHandle = null;
    this.setupDragEvents();
  }

  // Calculate coordinates and scales to fit the object inside SVG viewBox (600 x 600)
  getScaleParams(state) {
    const margin = 100;
    const viewSize = 600 - margin * 2; // 400px maximum drawing area
    
    // Scale factor (pixel/mm)
    const scale = viewSize / Math.max(state.width, state.height);
    
    // Object dimensions in pixels
    const w = state.width * scale;
    const h = state.height * scale;
    
    // Bottom center aligned to (300, 500)
    const cx = 300;
    const cy = 500;
    const x0 = cx - w / 2;
    const y0 = cy - h;
    
    return { scale, x0, y0, w, h, cx, cy };
  }

  update2D(state) {
    this.state = state;
    
    // Clear previous drawing
    this.modelGroup.innerHTML = '';
    this.annotationsGroup.innerHTML = '';
    this.handlesGroup.innerHTML = '';
    
    // Update theme class on parent container
    const container = document.getElementById('canvas-2d-view');
    if (container) {
      container.className = `canvas-scroll-wrap canvas-theme-${state.canvasTheme || 'charcoal'}`;
    }
    
    // Hide/show annotations group based on state
    if (this.annotationsGroup) {
      this.annotationsGroup.style.display = state.showDims !== false ? 'inline' : 'none';
    }
    
    // Update Grid Pattern Size and Visibility
    const gridPat = this.svg.getElementById('grid-pattern');
    const gridPatMajor = this.svg.getElementById('grid-pattern-major');
    const bgRect = this.svg.querySelector('rect[fill="url(#grid-pattern-major)"]');
    
    const gridSz = state.gridSize !== undefined ? Number(state.gridSize) : 20;
    
    if (gridSz === 0) {
      if (bgRect) bgRect.setAttribute('fill', 'none');
    } else {
      if (bgRect) bgRect.setAttribute('fill', 'url(#grid-pattern-major)');
      if (gridPat) {
        gridPat.setAttribute('width', gridSz);
        gridPat.setAttribute('height', gridSz);
        const path = gridPat.querySelector('path');
        if (path) path.setAttribute('d', `M ${gridSz} 0 L 0 0 0 ${gridSz}`);
      }
      if (gridPatMajor) {
        const majorSz = gridSz * 5;
        gridPatMajor.setAttribute('width', majorSz);
        gridPatMajor.setAttribute('height', majorSz);
        const rect = gridPatMajor.querySelector('rect');
        if (rect) {
          rect.setAttribute('width', majorSz);
          rect.setAttribute('height', majorSz);
        }
        const path = gridPatMajor.querySelector('path');
        if (path) path.setAttribute('d', `M ${majorSz} 0 L 0 0 0 ${majorSz}`);
      }
    }
    
    // Apply zoom transform to viewport group
    if (this.viewportGroup) {
      const zoom = state.canvasZoom || 1.0;
      this.viewportGroup.setAttribute('transform', `scale(${zoom})`);
    }
    
    // Set rotation transform around center (300, 300)
    const rot = state.rotation || 0;
    const transformStr = rot ? `rotate(${rot}, 300, 300)` : '';
    this.modelGroup.setAttribute('transform', transformStr);
    this.annotationsGroup.setAttribute('transform', transformStr);
    this.handlesGroup.setAttribute('transform', transformStr);
    
    const params = this.getScaleParams(state);
    
    if (state.viewMode === 'die-simulation') {
      this.drawDieSimulation(params, state);
      return;
    }
    
    // Render the specific archetype
    switch (state.template) {
      case 'std-window':
        this.drawStandardWindow(params, state);
        break;
      case 'arch-window':
        this.drawArchedWindow(params, state);
        break;
      case 'slope-window':
        this.drawSlopedWindow(params, state);
        break;
      case 'std-door':
        this.drawStandardDoor(params, state);
        break;
      case 'sliding-door':
        this.drawSlidingDoor(params, state);
        break;
    }
  }

  // DRAW EXTRUSION DIE SIMULATION PROFILE
  drawDieSimulation(params, state) {
    const scale = 2.0; // 2 pixels per mm constant scale
    const depth = state.depth;
    const frameWidth = state.frameWidth;
    
    const W_px = depth * scale;
    const H_px = frameWidth * scale;
    
    const cx = 300;
    const cy = 300;
    const x0 = cx - W_px / 2;
    const y0 = cy - H_px / 2;
    
    const ccd = Math.sqrt(depth * depth + frameWidth * frameWidth);
    const dieLimit = 180; // 180mm container size limit
    const isOutOfBounds = ccd > dieLimit;
    
    const outBoundsClass = isOutOfBounds ? ' out-of-bounds' : '';
    
    // 1. Draw Die Holder Circle (Orange/Red dashed)
    this.createCircle(this.modelGroup, cx, cy, (dieLimit * scale) / 2, 'die-circle-style');
    
    // 2. Draw CCD Bounding Circle (Green dashed)
    this.createCircle(this.modelGroup, cx, cy, (ccd * scale) / 2, 'ccd-circle-style' + outBoundsClass);
    
    // 3. Draw Profile Outer Wall
    // Proportional glazing pocket on top right
    const gw_mm = Math.min(24, depth * 0.35);
    const gh_mm = Math.min(20, frameWidth * 0.45);
    const gw = gw_mm * scale;
    const gh = gh_mm * scale;
    
    const outerPath = `M ${x0} ${y0} 
                        L ${x0 + W_px - gw} ${y0} 
                        L ${x0 + W_px - gw} ${y0 + gh} 
                        L ${x0 + W_px} ${y0 + gh} 
                        L ${x0 + W_px} ${y0 + H_px} 
                        L ${x0} ${y0 + H_px} Z`;
                        
    this.createPath(this.modelGroup, outerPath, 'profile-wall-style' + outBoundsClass);
    
    // 4. Draw Internal Webs (Division walls for thermal chambers)
    const wallT = 3.0 * scale; // 6px wall thickness
    
    // Vertical web 1: at 35% of W_px
    const vx1 = x0 + W_px * 0.35;
    this.createLine(this.modelGroup, vx1, y0, vx1, y0 + H_px, 'profile-web-style' + outBoundsClass);
    
    // Vertical web 2: at 70% of W_px
    const vx2 = x0 + W_px * 0.70;
    const webTopY = (vx2 < x0 + W_px - gw) ? y0 : y0 + gh;
    this.createLine(this.modelGroup, vx2, webTopY, vx2, y0 + H_px, 'profile-web-style' + outBoundsClass);
    
    // Horizontal web in center chamber
    const hy = y0 + H_px * 0.5;
    this.createLine(this.modelGroup, vx1, hy, vx2, hy, 'profile-web-style' + outBoundsClass);
    
    // 5. Draw Galvanized Steel Reinforcement in Center Chamber
    const steelW = vx2 - vx1 - wallT * 2;
    const steelH = H_px - wallT * 2;
    if (steelW > 10 && steelH > 10) {
      const steel = this.createRect(this.modelGroup, vx1 + wallT, y0 + wallT, steelW, steelH, 'profile-steel-style');
      steel.setAttribute('rx', '2');
    }
    
    // 6. Draw Glazing Details (Glass Pane & Gaskets)
    const glassW = 16 * scale;
    const glassX = x0 + W_px - gw / 2 - glassW / 2;
    const glassH = 70 * scale;
    const glassY = y0 + gh - glassH - 2 * scale;
    
    const glassGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    this.modelGroup.appendChild(glassGroup);
    
    // Left pane
    this.createRect(glassGroup, glassX, glassY, 4 * scale, glassH, 'profile-glass-style');
    // Right pane
    this.createRect(glassGroup, glassX + glassW - 4 * scale, glassY, 4 * scale, glassH, 'profile-glass-style');
    // Spacer bar
    this.createRect(glassGroup, glassX + 4 * scale, y0 + gh - 12 * scale, glassW - 8 * scale, 10 * scale, 'profile-gasket-style');
    
    // Gaskets at pocket lip
    this.createCircle(glassGroup, glassX - 2 * scale, y0 + gh, 3 * scale, 'profile-gasket-style');
    this.createCircle(glassGroup, glassX + glassW + 2 * scale, y0 + gh, 3 * scale, 'profile-gasket-style');
    
    // 7. Draw Dimensions
    this.drawDimensionLine(x0, y0 + H_px + 30, x0 + W_px, y0 + H_px + 30, `${depth} mm (Depth)`, 'h');
    this.drawDimensionLine(x0 - 30, y0 + H_px, x0 - 30, y0, `${frameWidth} mm (Border)`, 'v');
    
    // CCD diagonal line
    const ccdLine = this.createLine(this.annotationsGroup, cx, cy, x0, y0, 'dimension-line-style');
    ccdLine.setAttribute('stroke-dasharray', '3,3');
    if (isOutOfBounds) {
      ccdLine.setAttribute('style', 'stroke: var(--color-danger);');
    } else {
      ccdLine.setAttribute('style', 'stroke: var(--color-success);');
    }
    
    const tEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    tEl.setAttribute('x', cx - (cx - x0) / 2 + 10);
    tEl.setAttribute('y', cy - (cy - y0) / 2 - 10);
    tEl.setAttribute('class', 'dimension-text-style');
    tEl.setAttribute('fill', isOutOfBounds ? 'var(--color-danger)' : 'var(--color-success)');
    tEl.textContent = `CCD: ${ccd.toFixed(1)} mm`;
    this.annotationsGroup.appendChild(tEl);
    
    // 8. Interactive Drag Handles
    this.createHandle(x0 + W_px, y0 + H_px / 2, 'resize-depth');
    this.createHandle(x0 + W_px / 2, y0 + H_px, 'resize-framewidth');
  }

  // DRAW STANDARD WINDOW
  drawStandardWindow(params, state) {
    const { x0, y0, w, h, scale } = params;
    const f = state.frameWidth * scale; // frame width in px
    
    // Outer Frame Background
    this.createRect(this.modelGroup, x0, y0, w, h, 'frame-bg-style');
    // Inner glass area
    this.createRect(this.modelGroup, x0 + f, y0 + f, w - f*2, h - f*2, 'glass-bg-style');
    
    // Draw Glass Divisors (Mullions)
    this.drawMullions(x0 + f, y0 + f, w - f*2, h - f*2, state, scale);
    
    // Annotations
    this.drawDimensionLine(x0, y0 + h + 30, x0 + w, y0 + h + 30, `${state.width} mm`, 'h'); // Width
    this.drawDimensionLine(x0 - 30, y0 + h, x0 - 30, y0, `${state.height} mm`, 'v'); // Height
    this.drawDimensionLine(x0 + f, y0 + f + 15, x0, y0 + f + 15, `${state.frameWidth}`, 'h', true); // Frame thickness
    
    // Geometric Angles (90 deg corners)
    this.drawAngleArc(x0, y0 + h, 90, 270, '90°');
    this.drawAngleArc(x0 + w, y0 + h, 90, 180, '90°');
    
    // Drag Handles
    this.createHandle(x0 + w, y0, 'resize-both');
  }

  // DRAW ARCHED WINDOW
  drawArchedWindow(params, state) {
    const { x0, y0, w, h, scale } = params;
    const f = state.frameWidth * scale;
    const archH = state.archHeight * scale;
    
    // Standard base height (straight part)
    const baseH = h - archH;
    
    // Outer frame path: Start bottom left -> bottom right -> straight up to arch start -> arch curve to peak -> arch curve to top left start -> down to start
    // Circular Arch math: Peak is at (x0 + w/2, y0). Arch starts on sides at y0 + archH
    const xLeft = x0;
    const xRight = x0 + w;
    const xCenter = x0 + w/2;
    const yBase = y0 + h;
    const yArchStart = y0 + archH;
    const yPeak = y0;
    
    // R = (W^2 / 8H) + H/2
    const archMM = state.archHeight;
    const wMM = state.width;
    const R_mm = (wMM * wMM) / (8 * archMM) + archMM / 2;
    const R_px = R_mm * scale;

    const pathOuterStr = `M ${xLeft} ${yBase} 
                          L ${xRight} ${yBase} 
                          L ${xRight} ${yArchStart} 
                          A ${R_px} ${R_px} 0 0 0 ${xLeft} ${yArchStart} Z`;
                          
    this.createPath(this.modelGroup, pathOuterStr, 'frame-bg-style');
    
    // Inner glass path: similar, inset by frame width f
    // For inner path we need to offset coordinates along the normal vector.
    // Simplifying inner arch path: inner bottom-left is x0+f, inner bottom-right is x0+w-f
    // Inner yBase is yBase-f, inner yArchStart is yArchStart. 
    // To make it look reasonably accurate and clean for SVG:
    const glassLeft = xLeft + f;
    const glassRight = xRight - f;
    const glassBase = yBase - f;
    const glassArchStart = yArchStart + f * 0.5; // simple approximation
    const glassR = Math.max(0, R_px - f);
    
    const pathInnerStr = `M ${glassLeft} ${glassBase} 
                          L ${glassRight} ${glassBase} 
                          L ${glassRight} ${glassArchStart} 
                          A ${glassR} ${glassR} 0 0 0 ${glassLeft} ${glassArchStart} Z`;
    this.createPath(this.modelGroup, pathInnerStr, 'glass-bg-style');
    
    // Glass dividers (Mullions in the straight rectangular part)
    if (baseH > f * 2) {
      this.drawMullions(glassLeft, glassArchStart, glassRight - glassLeft, glassBase - glassArchStart, state, scale, false);
    }
    
    // Sunburst / Fan dividers in the arch part
    const numSpokes = state.cols;
    if (numSpokes > 1) {
      const archCenterY = yArchStart + (R_px - archH); // Y coordinate of circle center
      for (let i = 1; i < numSpokes; i++) {
        const angleRad = Math.PI + (i * Math.PI) / numSpokes;
        const xOuter = xCenter + R_px * Math.cos(angleRad);
        const yOuter = archCenterY + R_px * Math.sin(angleRad);
        
        // Clamp Y to not go below archStart visually
        const yClamped = Math.min(yOuter, yArchStart);
        
        this.createLine(this.modelGroup, xCenter, archCenterY - (R_px - archH) + f, xOuter, yClamped, 'mullion-style');
      }
    }

    // Annotations
    this.drawDimensionLine(xLeft, yBase + 30, xRight, yBase + 30, `${state.width} mm`, 'h'); // Width
    this.drawDimensionLine(xLeft - 30, yBase, xLeft - 30, yArchStart, `${state.height - state.archHeight} mm`, 'v'); // Rect Height
    this.drawDimensionLine(xRight + 30, yBase, xRight + 30, yPeak, `${state.height} mm`, 'v'); // Max Height
    this.drawDimensionLine(xCenter, yArchStart, xCenter, yPeak, `${state.archHeight} mm`, 'v', true); // Arch Height
    
    // Arch Angle Calculations
    // Tangent angle at arch start: angle with horizontal
    // tan(theta) = dy/dx on circle. At arch start (x = -W/2 relative to center), dx/dy relationship:
    // angle = acos( (W/2) / R )
    const halfW = wMM / 2;
    let angleDeg = 90;
    if (R_mm > halfW) {
      angleDeg = (Math.acos(halfW / R_mm) * 180) / Math.PI;
    }
    const slopeAngle = parseFloat(angleDeg.toFixed(1));
    
    // Left arch start angle
    this.drawAngleArc(xLeft, yArchStart, slopeAngle, 270, `${slopeAngle}°`);
    this.drawAngleArc(xRight, yArchStart, slopeAngle, 180 + (90 - slopeAngle), `${slopeAngle}°`);
    
    // Drag Handles
    this.createHandle(xRight, yBase, 'resize-width');
    this.createHandle(xCenter, yPeak, 'resize-arch');
  }

  // DRAW SLOPED WINDOW
  drawSlopedWindow(params, state) {
    const { x0, y0, w, h, scale } = params;
    const f = state.frameWidth * scale;
    
    // Left jamb and right jamb heights
    const hLeft = state.leftHeight * scale;
    const hRight = state.rightHeight * scale;
    
    const xLeft = x0;
    const xRight = x0 + w;
    const yBase = y0 + h;
    const yTopLeft = yBase - hLeft;
    const yTopRight = yBase - hRight;
    
    // Outer frame path: polygon
    const pathOuter = `M ${xLeft} ${yBase} L ${xRight} ${yBase} L ${xRight} ${yTopRight} L ${xLeft} ${yTopLeft} Z`;
    this.createPath(this.modelGroup, pathOuter, 'frame-bg-style');
    
    // Inner Glass path (inset by f)
    // For geometry: normal vector offset. To keep simple and clean:
    const glassLeft = xLeft + f;
    const glassRight = xRight - f;
    const glassBase = yBase - f;
    
    // Calculate sloped angle
    const dy = yTopRight - yTopLeft;
    const dx = xRight - xLeft;
    const angleRad = Math.atan2(dy, dx);
    const angleDeg = (Math.abs(angleRad) * 180) / Math.PI;
    const slopeAngle = parseFloat(angleDeg.toFixed(1));
    
    // Offset top corner glass heights based on thickness and slope
    const glassTopLeft = yTopLeft + f / Math.cos(angleRad) + f * Math.sin(angleRad);
    const glassTopRight = yTopRight + f / Math.cos(angleRad) - f * Math.sin(angleRad);
    
    const pathInner = `M ${glassLeft} ${glassBase} L ${glassRight} ${glassBase} L ${glassRight} ${glassTopRight} L ${glassLeft} ${glassTopLeft} Z`;
    this.createPath(this.modelGroup, pathInner, 'glass-bg-style');
    
    // Mullions inside the sloped window
    this.drawMullions(glassLeft, Math.min(glassTopLeft, glassTopRight), glassRight - glassLeft, glassBase - Math.min(glassTopLeft, glassTopRight), state, scale, false);
    
    // Annotations
    this.drawDimensionLine(xLeft, yBase + 30, xRight, yBase + 30, `${state.width} mm`, 'h'); // Width
    this.drawDimensionLine(xLeft - 30, yBase, xLeft - 30, yTopLeft, `${state.leftHeight} mm`, 'v'); // Left Height
    this.drawDimensionLine(xRight + 30, yBase, xRight + 30, yTopRight, `${state.rightHeight} mm`, 'v'); // Right Height
    
    // Slope Angle Indicators
    if (state.leftHeight > state.rightHeight) {
      // Slopes down left-to-right
      this.drawAngleArc(xRight, yTopRight, slopeAngle, 180, `${slopeAngle}°`);
      // Display slope pitch line indicator
      this.drawSlopeIndicator(xLeft + 50, yTopLeft + 30, xLeft + 120, yTopLeft + 30 + (120-50)*Math.tan(angleRad), `${slopeAngle}°`);
    } else if (state.leftHeight < state.rightHeight) {
      // Slopes up left-to-right
      this.drawAngleArc(xLeft, yTopLeft, slopeAngle, 0, `${slopeAngle}°`);
      this.drawSlopeIndicator(xLeft + 50, yTopLeft - 30, xLeft + 120, yTopLeft - 30 + (120-50)*Math.tan(angleRad), `${slopeAngle}°`);
    }

    // Drag Handles
    this.createHandle(xLeft, yTopLeft, 'resize-left');
    this.createHandle(xRight, yTopRight, 'resize-right');
    this.createHandle(xRight, yBase, 'resize-width');
  }

  // DRAW STANDARD DOOR
  drawStandardDoor(params, state) {
    const { x0, y0, w, h, scale } = params;
    const f = state.frameWidth * scale;
    
    // Outer Frame
    this.createRect(this.modelGroup, x0, y0, w, h, 'frame-bg-style');
    
    // Core Door Leaf (slightly inset by frame gaps, e.g. 5mm = 0.5px scaled)
    const gap = 3 * scale;
    const doorX = x0 + f;
    const doorY = y0 + gap;
    const doorW = w - f * 2;
    const doorH = h - f - gap;
    this.createRect(this.modelGroup, doorX, doorY, doorW, doorH, 'door-leaf-style');
    
    // Draw classic panel styling based on rows/cols setting
    // Let's divide the door leaf into panels
    const panelCols = state.cols;
    const panelRows = state.rows;
    const pBorder = 16 * scale; // margins inside leaf
    const pGap = 12 * scale; // gap between panels
    
    const availW = doorW - pBorder * 2 - pGap * (panelCols - 1);
    const availH = doorH - pBorder * 2 - pGap * (panelRows - 1);
    
    const pW = availW / panelCols;
    const pH = availH / panelRows;
    
    for (let c = 0; c < panelCols; c++) {
      for (let r = 0; r < panelRows; r++) {
        const px = doorX + pBorder + c * (pW + pGap);
        const py = doorY + pBorder + r * (pH + pGap);
        
        // Solid wood panels (default) or glass inserts based on settings
        if (state.glassType !== 'glass-none' && r === 0) {
          // Top panels are glass
          this.createRect(this.modelGroup, px, py, pW, pH, 'glass-bg-style');
          // Add inner highlight
          this.createRect(this.modelGroup, px + 2, py + 2, pW - 4, pH - 4, 'glass-highlight-style');
        } else {
          // Wooden inset panels
          this.createRect(this.modelGroup, px, py, pW, pH, 'door-panel-style');
          // Shadow bevel border
          this.createRect(this.modelGroup, px + 3, py + 3, pW - 6, pH - 6, 'door-panel-inner-style');
        }
      }
    }
    
    // Door Handle
    const handleR = 4 * scale;
    const handleX = doorX + doorW - 15 * scale;
    const handleY = doorY + doorH * 0.55; // standard lock height
    
    this.createCircle(this.modelGroup, handleX, handleY, handleR, 'handle-plate-style');
    this.createLine(this.modelGroup, handleX, handleY, handleX - 10 * scale, handleY, 'handle-lever-style');
    
    // Annotations
    this.drawDimensionLine(x0, y0 + h + 30, x0 + w, y0 + h + 30, `${state.width} mm`, 'h'); // Width
    this.drawDimensionLine(x0 - 30, y0 + h, x0 - 30, y0, `${state.height} mm`, 'v'); // Height
    
    // Corners
    this.drawAngleArc(x0, y0 + h, 90, 270, '90°');
    this.drawAngleArc(x0 + w, y0 + h, 90, 180, '90°');
    
    // Drag Handles
    this.createHandle(x0 + w, y0, 'resize-both');
  }

  // DRAW SLIDING DOOR
  drawSlidingDoor(params, state) {
    const { x0, y0, w, h, scale } = params;
    const f = state.frameWidth * scale;
    
    // Outer Frame
    this.createRect(this.modelGroup, x0, y0, w, h, 'frame-bg-style');
    
    // Two sliding panels (Left and Right, overlapping slightly in the middle)
    const panelW = (w - f * 2) / 2 + 10 * scale; // slightly larger for middle overlap
    
    // Left Fixed/Sliding Panel
    this.createRect(this.modelGroup, x0 + f, y0 + f, panelW, h - f * 2, 'door-panel-style');
    this.createRect(this.modelGroup, x0 + f + 15 * scale, y0 + f + 15 * scale, panelW - 30 * scale, h - f * 2 - 30 * scale, 'glass-bg-style');
    
    // Right Sliding Panel (drawn overlapping on top)
    const rx = x0 + w - f - panelW;
    this.createRect(this.modelGroup, rx, y0 + f, panelW, h - f * 2, 'door-panel-style');
    this.createRect(this.modelGroup, rx + 15 * scale, y0 + f + 15 * scale, panelW - 30 * scale, h - f * 2 - 30 * scale, 'glass-bg-style');
    
    // Handle on the right sliding panel
    const handleX = rx + 8 * scale;
    const handleY = y0 + h * 0.5;
    this.createRect(this.modelGroup, handleX, handleY - 20 * scale, 4 * scale, 40 * scale, 'handle-lever-style');
    
    // Slider Arrow indicator
    this.drawArrowIndicator(rx + panelW - 40 * scale, y0 + h * 0.5, rx + panelW - 80 * scale, y0 + h * 0.5);
    
    // Annotations
    this.drawDimensionLine(x0, y0 + h + 30, x0 + w, y0 + h + 30, `${state.width} mm`, 'h'); // Width
    this.drawDimensionLine(x0 - 30, y0 + h, x0 - 30, y0, `${state.height} mm`, 'v'); // Height
    
    // Drag Handles
    this.createHandle(x0 + w, y0, 'resize-both');
  }

  // Draw vertical/horizontal mullions grid
  drawMullions(x, y, w, h, state, scale, drawBorders = true) {
    const cols = state.cols;
    const rows = state.rows;
    const mWidth = state.mullionWidth * scale;
    
    // Horizontal mullions
    for (let r = 1; r < rows; r++) {
      const my = y + (h * r) / rows - mWidth / 2;
      this.createRect(this.modelGroup, x, my, w, mWidth, 'mullion-style');
    }
    
    // Vertical mullions
    for (let c = 1; c < cols; c++) {
      const mx = x + (w * c) / cols - mWidth / 2;
      this.createRect(this.modelGroup, mx, y, mWidth, h, 'mullion-style');
    }
  }

  // Annotation helpers
  drawDimensionLine(x1, y1, x2, y2, text, dir, short = false) {
    const color = 'var(--text-muted)';
    const g = this.annotationsGroup;
    
    // Draw extension ticks/lines
    const tickLen = short ? 4 : 8;
    if (dir === 'h') {
      this.createLine(g, x1, y1 - tickLen, x1, y1 + tickLen, 'dimension-tick-style');
      this.createLine(g, x2, y2 - tickLen, x2, y2 + tickLen, 'dimension-tick-style');
    } else {
      this.createLine(g, x1 - tickLen, y1, x1 + tickLen, y1, 'dimension-tick-style');
      this.createLine(g, x2 - tickLen, y2, x2 + tickLen, y2, 'dimension-tick-style');
    }
    
    // Draw main arrow line
    this.createLine(g, x1, y1, x2, y2, 'dimension-line-style');
    
    // Add text box in middle
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    
    const textEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    textEl.setAttribute('x', cx);
    textEl.setAttribute('y', dir === 'h' ? cy - 6 : cy + 4);
    textEl.setAttribute('text-anchor', 'middle');
    textEl.setAttribute('class', 'dimension-text-style');
    textEl.textContent = text;
    g.appendChild(textEl);
  }

  drawAngleArc(cx, cy, angle, startAngleDeg, label) {
    const r = 24; // radius of indicator
    const startAngleRad = (startAngleDeg * Math.PI) / 180;
    const endAngleRad = ((startAngleDeg + angle) * Math.PI) / 180;
    
    const x1 = cx + r * Math.cos(startAngleRad);
    const y1 = cy + r * Math.sin(startAngleRad);
    const x2 = cx + r * Math.cos(endAngleRad);
    const y2 = cy + r * Math.sin(endAngleRad);
    
    const largeArc = angle > 180 ? 1 : 0;
    
    // Arc path
    const pathStr = `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`;
    
    this.createPath(this.annotationsGroup, pathStr, 'angle-arc-style');
    
    // Angle text placement
    const textAngleRad = ((startAngleDeg + angle / 2) * Math.PI) / 180;
    const tx = cx + (r + 14) * Math.cos(textAngleRad);
    const ty = cy + (r + 14) * Math.sin(textAngleRad) + 3;
    
    const textEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    textEl.setAttribute('x', tx);
    textEl.setAttribute('y', ty);
    textEl.setAttribute('text-anchor', 'middle');
    textEl.setAttribute('class', 'angle-text-style');
    textEl.textContent = label;
    this.annotationsGroup.appendChild(textEl);
  }
  
  drawSlopeIndicator(x1, y1, x2, y2, label) {
    const g = this.annotationsGroup;
    this.createLine(g, x1, y1, x2, y2, 'slope-pitch-style');
    this.createLine(g, x1, y1, x2, y1, 'dimension-tick-style'); // flat base
    
    // Display angle arc
    const angle = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
    this.drawAngleArc(x1, y1, Math.abs(angle), angle < 0 ? 360 + angle : 0, label);
  }
  
  drawArrowIndicator(x1, y1, x2, y2) {
    const g = this.modelGroup;
    this.createLine(g, x1, y1, x2, y2, 'sliding-arrow-style');
    
    // Arrow head
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 8;
    const ax1 = x2 - headLen * Math.cos(angle - Math.PI/6);
    const ay1 = y2 - headLen * Math.sin(angle - Math.PI/6);
    const ax2 = x2 - headLen * Math.cos(angle + Math.PI/6);
    const ay2 = y2 - headLen * Math.sin(angle + Math.PI/6);
    
    this.createLine(g, x2, y2, ax1, ay1, 'sliding-arrow-style');
    this.createLine(g, x2, y2, ax2, ay2, 'sliding-arrow-style');
  }

  // SVG Primitive Creation Helpers
  createRect(parent, x, y, w, h, className) {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', x);
    rect.setAttribute('y', y);
    rect.setAttribute('width', Math.max(0, w));
    rect.setAttribute('height', Math.max(0, h));
    rect.setAttribute('class', className);
    parent.appendChild(rect);
    return rect;
  }

  createCircle(parent, cx, cy, r, className) {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', cx);
    circle.setAttribute('cy', cy);
    circle.setAttribute('r', r);
    circle.setAttribute('class', className);
    parent.appendChild(circle);
    return circle;
  }

  createLine(parent, x1, y1, x2, y2, className) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', x1);
    line.setAttribute('y1', y1);
    line.setAttribute('x2', x2);
    line.setAttribute('y2', y2);
    line.setAttribute('class', className);
    parent.appendChild(line);
    return line;
  }

  createPath(parent, d, className) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', className);
    parent.appendChild(path);
    return path;
  }

  createHandle(x, y, type) {
    const handle = this.createCircle(this.handlesGroup, x, y, 6, `drag-handle ${type}`);
    handle.setAttribute('data-type', type);
    return handle;
  }

  // Interactive SVG Dragging
  setupDragEvents() {
    let startX, startY;
    let initialWidth, initialHeight;
    let initialArchHeight;
    let initialLeftHeight, initialRightHeight;
    let initialDepth, initialFrameWidth;
    
    const onMouseDown = (e) => {
      if (e.target.classList.contains('drag-handle')) {
        this.draggedHandle = e.target;
        const type = this.draggedHandle.getAttribute('data-type');
        
        startX = e.clientX;
        startY = e.clientY;
        
        initialWidth = this.state.width;
        initialHeight = this.state.height;
        initialArchHeight = this.state.archHeight;
        initialLeftHeight = this.state.leftHeight;
        initialRightHeight = this.state.rightHeight;
        initialDepth = this.state.depth;
        initialFrameWidth = this.state.frameWidth;
        
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        e.preventDefault();
      }
    };
    
     const onMouseMove = (e) => {
       if (!this.draggedHandle) return;
       
       const type = this.draggedHandle.getAttribute('data-type');
       const params = this.getScaleParams(this.state);
       
       const zoom = this.state.canvasZoom || 1.0;
       const currentScale = (this.state.viewMode === 'die-simulation' ? 2.0 : params.scale) * zoom;
       const dx = (e.clientX - startX) / currentScale;
       const dy = (e.clientY - startY) / currentScale;
       
       // Rotate dx, dy back by state.rotation to align with the local rotated coordinate system!
       const rotRad = -((this.state.rotation || 0) * Math.PI) / 180;
       const cosR = Math.cos(rotRad);
       const sinR = Math.sin(rotRad);
       const localDx = dx * cosR - dy * sinR;
       const localDy = dx * sinR + dy * cosR;
       
       let updates = {};
       
       // Calculate grid snap size if enabled
       const snapStep = (this.state.gridSnap && this.state.gridSize > 0) ? Number(this.state.gridSize) : 1;
       
       if (type.includes('width') || type === 'resize-both') {
         const rawWidth = initialWidth + localDx * 2;
         updates.width = Math.min(1500, Math.max(400, Math.round(rawWidth / snapStep) * snapStep));
       }
       
       if (type.includes('both')) {
         const rawHeight = initialHeight - localDy;
         updates.height = Math.min(2200, Math.max(600, Math.round(rawHeight / snapStep) * snapStep));
       }
       
       if (type === 'resize-arch') {
         const rawArch = initialArchHeight - localDy;
         updates.archHeight = Math.min(600, Math.max(100, Math.round(rawArch / snapStep) * snapStep));
         updates.archHeight = Math.min(updates.archHeight, this.state.height * 0.5);
       }
       
       if (type === 'resize-left') {
         const rawLeft = initialLeftHeight - localDy;
         updates.leftHeight = Math.min(2200, Math.max(400, Math.round(rawLeft / snapStep) * snapStep));
       }
       
       if (type === 'resize-right') {
         const rawRight = initialRightHeight - localDy;
         updates.rightHeight = Math.min(2200, Math.max(400, Math.round(rawRight / snapStep) * snapStep));
       }
       
       if (type === 'resize-depth') {
         // Depth snaps to smaller intervals (e.g. 2mm) or grid density snap if enabled
         const depthSnap = (this.state.gridSnap && this.state.gridSize > 0) ? Math.min(5, Number(this.state.gridSize)) : 2;
         const rawDepth = initialDepth + localDx * 2;
         updates.depth = Math.min(150, Math.max(40, Math.round(rawDepth / depthSnap) * depthSnap));
       }
       
       if (type === 'resize-framewidth') {
         const frameSnap = (this.state.gridSnap && this.state.gridSize > 0) ? Math.min(5, Number(this.state.gridSize)) : 2;
         const rawFrame = initialFrameWidth + localDy * 2;
         updates.frameWidth = Math.min(120, Math.max(30, Math.round(rawFrame / frameSnap) * frameSnap));
       }
       
       if (Object.keys(updates).length > 0) {
         this.onChange(updates);
       }
     };
    
    const onMouseUp = () => {
      this.draggedHandle = null;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
    
    this.svg.addEventListener('mousedown', onMouseDown);
  }
}
