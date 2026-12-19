import { afterEach, describe, expect, it } from 'vitest';
import { assertWritable, isWriteLocked, setWriteLock } from './writeLock';

afterEach(() => setWriteLock(null));

describe('writeLock', () => {
  it("laisse passer tant que rien n'est verrouillé", () => {
    expect(isWriteLocked()).toBe(false);
    expect(() => assertWritable()).not.toThrow();
  });

  it('lève la phrase du verrou, pour que l’écran n’ait rien à réinventer', () => {
    // Arrange
    setWriteLock("L'essai de 30 jours est terminé.");

    // Act / Assert
    expect(isWriteLocked()).toBe(true);
    expect(() => assertWritable()).toThrow("L'essai de 30 jours est terminé.");
  });

  it('se rouvre dès qu’une licence est importée', () => {
    setWriteLock('fermé');

    setWriteLock(null);

    expect(isWriteLocked()).toBe(false);
    expect(() => assertWritable()).not.toThrow();
  });
});
