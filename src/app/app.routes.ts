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
    path: 'chess/bot',
    loadComponent: () =>
      import('./games/chess/components/chess-bot-room/chess-bot-room.component').then(
        (m) => m.ChessBotRoomComponent
      ),
    title: 'Cờ Vua vs Bot AI | PlayBox',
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
    path: 'war-chess',
    loadComponent: () =>
      import('./games/war-chess/components/war-chess-room/war-chess-room.component').then(
        (m) => m.WarChessRoomComponent
      ),
    title: 'Cờ Vua 3D — War Chess | PlayBox',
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
    path: 'xiangqi/bot',
    loadComponent: () =>
      import('./games/xiangqi/components/xiangqi-bot-room/xiangqi-bot-room.component').then(
        (m) => m.XiangqiBotRoomComponent
      ),
    title: 'Cờ Tướng vs Bot AI | PlayBox',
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
    path: 'monopoly',
    loadComponent: () =>
      import('./games/monopoly/monopoly-lobby.component').then(
        (m) => m.MonopolyLobbyComponent
      ),
    title: 'Cờ Tỉ Phú Quy Nhơn — Sảnh phòng | PlayBox',
  },
  {
    path: 'monopoly/:roomCode',
    loadComponent: () =>
      import('./games/monopoly/monopoly-room.component').then(
        (m) => m.MonopolyRoomComponent
      ),
    title: 'Phòng Cờ Tỉ Phú Quy Nhơn | PlayBox',
  },
  {
    path: 'tien-len',
    loadComponent: () =>
      import('./games/tien-len/components/tien-len-lobby/tien-len-lobby.component').then(
        (m) => m.TienLenLobbyComponent
      ),
    title: 'Tiến Lên Miền Nam — Sảnh phòng | PlayBox',
  },
  {
    path: 'tien-len/:roomCode',
    loadComponent: () =>
      import('./games/tien-len/components/tien-len-room/tien-len-room.component').then(
        (m) => m.TienLenRoomComponent
      ),
    title: 'Bàn Tiến Lên Miền Nam | PlayBox',
  },
  {
    path: '**',
    redirectTo: '',
  },
];
