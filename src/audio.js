// Stepper Motor Sound Synthesizer (Web Audio API)
export class SoundSynth {
  constructor() {
    this.ctx = null;
    this.oscX = null;
    this.oscY = null;
    this.filter = null;
    this.gain = null;
    
    this.isEnabled = false;
    this.isInitialized = false;
  }

  init() {
    if (this.isInitialized) return;
    
    try {
      // Create Web Audio Context
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioContext();
      
      // X-Axis Oscillator (Triangle wave)
      this.oscX = this.ctx.createOscillator();
      this.oscX.type = 'triangle';
      this.oscX.frequency.setValueAtTime(0, this.ctx.currentTime);
      
      // Y-Axis Oscillator (Triangle wave, slightly detuned for realism)
      this.oscY = this.ctx.createOscillator();
      this.oscY.type = 'sawtooth';
      this.oscY.frequency.setValueAtTime(0, this.ctx.currentTime);
      
      // Lowpass/Bandpass filter to emulate printer casing resonance
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'bandpass';
      this.filter.frequency.setValueAtTime(320, this.ctx.currentTime); // resonant box freq
      this.filter.Q.setValueAtTime(2.5, this.ctx.currentTime);
      
      // Master Gain Node (volume control)
      this.gain = this.ctx.createGain();
      this.gain.gain.setValueAtTime(0.0, this.ctx.currentTime); // Start muted
      
      // Connect nodes
      this.oscX.connect(this.filter);
      this.oscY.connect(this.filter);
      this.filter.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      
      // Start oscillators
      this.oscX.start();
      this.oscY.start();
      
      this.isInitialized = true;
      console.log("Stepper motor synthesizer initialized successfully.");
    } catch (e) {
      console.error("Failed to initialize Web Audio API:", e);
    }
  }

  enable(boolean) {
    this.isEnabled = boolean;
    
    if (this.isEnabled) {
      this.init(); // Auto-init on first toggle
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    } else {
      if (this.gain) {
        this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }
  }

  // Set printer nozzle movement speed pitch
  setPitch(speedFactor) {
    if (!this.isEnabled || !this.isInitialized || !this.ctx) return;
    
    const now = this.ctx.currentTime;
    
    if (speedFactor === 0) {
      // Fade out slowly
      this.gain.gain.setTargetAtTime(0.0, now, 0.08);
    } else {
      // Map speed factor (0.0 to 1.0) to frequencies
      // Standard stepper motor sound is between 120Hz and 550Hz
      const freqX = 120 + speedFactor * 320;
      const freqY = 122 + speedFactor * 323; // slight offset
      
      // Pitch ramp curves
      this.oscX.frequency.setTargetAtTime(freqX, now, 0.03);
      this.oscY.frequency.setTargetAtTime(freqY, now, 0.03);
      
      // Volume scales with speed (faster = slightly louder whirr)
      // Keep it very quiet (0.02 - 0.06 max) to be pleasant!
      const volume = 0.012 + speedFactor * 0.018;
      this.gain.gain.setTargetAtTime(volume, now, 0.04);
      
      // Resonant filter frequency shifts slightly with speed
      const filterFreq = 260 + speedFactor * 120;
      this.filter.frequency.setTargetAtTime(filterFreq, now, 0.05);
    }
  }
}
