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
    path: 'xiangqi',
    loadComponent: () =>
      import('./games/xiangqi/components/xiangqi-lobby/xiangqi-lobby.component').then(
        (m) => m.XiangqiLobbyComponent
      ),
    title: 'Cờ Tướng — Sảnh phòng | PlayBox',
  },
  {
    path: 'xiangqi/:roomCode',
    loadComponent: () =>
      import('./games/xiangqi/components/xiangqi-room/xiangqi-room.component').then(
        (m) => m.XiangqiRoomComponent
      ),
    title: 'Phòng Cờ Tướng | PlayBox',
  },
  {
    path: '**',
    redirectTo: '',
  },
];
