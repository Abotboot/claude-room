import { ColorMatrixFilter, type Container } from 'pixi.js';
import { moodMatrix, type Mood } from './moods';

/**
 * One colour-matrix filter on the office scene container (never per sprite). Natural removes
 * it, so the default office costs nothing extra. The filter renders at the screen's resolution,
 * so the pixel art stays sharp on high-density displays.
 */
export class MoodFilter {
  private filter: ColorMatrixFilter | null = null;
  private current: Mood = 'natural';

  constructor(private readonly scene: Container) {}

  get mood(): Mood {
    return this.current;
  }

  /** The matrix the scene is drawn with now (null: no filter), for the e2e hook. */
  get matrix(): readonly number[] | null {
    return this.filter && this.current !== 'natural' ? [...this.filter.matrix] : null;
  }

  set(mood: Mood): void {
    this.current = mood;
    const matrix = moodMatrix(mood);
    if (!matrix) {
      this.scene.filters = [];
      return;
    }
    this.filter ??= new ColorMatrixFilter({ resolution: 'inherit', antialias: 'off' });
    this.filter.matrix = [...matrix] as ColorMatrixFilter['matrix'];
    this.scene.filters = [this.filter];
  }
}
