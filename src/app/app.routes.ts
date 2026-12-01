import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/home/home.component').then((m) => m.HomeComponent),
    title: 'PlayBox — Sảnh Mini-Game Multiplayer',
  },
  {
    path: 'chess',
    loadComponent: () =>
      import('./games/chess/components/chess-lobby/chess-lobby.component').then(
        (m) => m.ChessLobbyComponent
      ),
    title: 'Cờ Vua — Sảnh phòng | PlayBox',
  },
  {
    path: 'chess/:roomCode',
    loadComponent: () =>
      import('./games/chess/components/chess-room/chess-room.component').then(
        (m) => m.ChessRoomComponent
      ),
    title: 'Phòng Cờ Vua | PlayBox',
  },
  {
    path: '**',
    redirectTo: '',
  },
];
