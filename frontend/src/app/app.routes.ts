import { Routes } from '@angular/router';
import { BhajanListComponent } from './components/bhajan-list/bhajan-list.component';
import { BhajanViewComponent } from './components/bhajan-view/bhajan-view.component';
import { BhajanFormComponent } from './components/bhajan-form/bhajan-form.component';
import { TodayListComponent } from './components/today-list/today-list.component';
import { LoginComponent } from './components/login/login.component';
import { SignupComponent } from './components/signup/signup.component';
import { editorGuard } from './guards/editor.guard';

export const routes: Routes = [
  { path: '', component: BhajanListComponent, data: { favoritesOnly: false } },
  { path: 'favorites', component: BhajanListComponent, data: { favoritesOnly: true } },
  { path: 'today', component: TodayListComponent },
  { path: 'login', component: LoginComponent },
  { path: 'signup', component: SignupComponent },
  { path: 'add', component: BhajanFormComponent, canActivate: [editorGuard] },
  { path: 'edit/:id', component: BhajanFormComponent, canActivate: [editorGuard] },
  { path: 'bhajan/:id', component: BhajanViewComponent },
  { path: '**', redirectTo: '' },
];
