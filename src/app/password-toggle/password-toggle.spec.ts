import { TestBed } from '@angular/core/testing';
import { PasswordToggleComponent } from './password-toggle';

describe('PasswordToggleComponent', () => {
  it('affiche puis masque le mot de passe, sans toucher à sa valeur', async () => {
    const field = document.createElement('input');
    field.type = 'password';
    field.value = 'secret123';
    const fixture = TestBed.createComponent(PasswordToggleComponent);
    fixture.componentRef.setInput('field', field);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    button.click();
    await fixture.whenStable();
    expect(field.type).toBe('text');
    expect(field.value).toBe('secret123');
    expect(button.getAttribute('aria-pressed')).toBe('true');

    button.click();
    await fixture.whenStable();
    expect(field.type).toBe('password');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });
});
