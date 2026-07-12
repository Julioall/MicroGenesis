import Phaser from 'phaser';
import './style.css';
import { GameScene } from './scenes/GameScene';

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'game',
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: '#06101d',
  scene: [GameScene],
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias: true,
    pixelArt: false,
    powerPreference: 'high-performance',
  },
});
