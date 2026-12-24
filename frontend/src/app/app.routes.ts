import { Routes } from '@angular/router';
import { BhajanListComponent } from './components/bhajan-list/bhajan-list.component';
import { BhajanViewComponent } from './components/bhajan-view/bhajan-view.component';
import { BhajanFormComponent } from './components/bhajan-form/bhajan-form.component';
import { TodayListComponent } from './components/today-list/today-list.component';

export const routes: Routes = [
  { path: '', component: BhajanListComponent, data: { favoritesOnly: false } },
  { path: 'favorites', component: BhajanListComponent, data: { favoritesOnly: true } },
  { path: 'today', component: TodayListComponent },
  { path: 'add', component: BhajanFormComponent },
  { path: 'edit/:id', component: BhajanFormComponent },
  { path: 'bhajan/:id', component: BhajanViewComponent },
  { path: '**', redirectTo: '' },
];
