import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { SessionService } from '../../core/services/session.service';
import { StartService } from '../../core/services/start.service';
import { ModalComponent } from '../modal/modal.component';

/** «Попробовать» → «Как вас зовут?» → новая сессия → /workspace. Регистрации и входа нет. */
@Component({
  selector: 'app-name-modal',
  imports: [ModalComponent],
  templateUrl: './name-modal.component.html',
  styleUrl: './name-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NameModalComponent {
  protected readonly start = inject(StartService);
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  protected readonly name = signal('');
  protected readonly touched = signal(false);
  protected readonly fresh = signal(false);
  protected readonly valid = computed(() => this.name().trim().length >= 2);
  protected readonly existing = computed(() => (this.fresh() ? null : this.session.user()));

  constructor() {
    effect(() => {
      if (this.start.isOpen()) {
        this.fresh.set(false);
        this.touched.set(false);
        this.name.set('');
        setTimeout(() => this.input()?.nativeElement.focus(), 60);
      }
    });
  }

  protected submit(e: Event): void {
    e.preventDefault();
    this.touched.set(true);
    if (!this.valid()) return;
    this.session.start(this.name());
    this.go();
  }

  protected continueSession(): void {
    this.go();
  }

  protected startOver(): void {
    this.fresh.set(true);
    setTimeout(() => this.input()?.nativeElement.focus(), 30);
  }

  private go(): void {
    const next = this.start.next();
    this.start.close();
    this.router.navigateByUrl(next);
  }
}
