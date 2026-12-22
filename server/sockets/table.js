// Console events for the table (seats and their positions) and the turn order.
'use strict';

const VL = require('../../public/common.js');
const { TABLE_SHAPES } = require('../config');
const { store, findPlayer } = require('../state');
const game = require('../game');

module.exports = ({ adminOn }) => {
  const seatAt = (i) => (Number.isInteger(i) ? store.state.table.seats[i] : undefined);

  adminOn('admin:seat', ({ seat, pid }) => {
    const seats = store.state.table.seats;
    const target = seatAt(seat);
    if (!target) return 'err.seatNotFound';
    if (pid) {
      if (!findPlayer(pid)) return 'err.playerNotFound';
      const from = seats.find((x) => x.pid === pid);
      if (from) from.pid = target.pid; // swap with whoever sat here
      target.pid = pid;
    } else {
      target.pid = null;
    }
    game.seatingChanged();
  });

  adminOn('admin:seatPos', ({ seat, x, y }) => {
    const target = seatAt(seat);
    const nx = Number(x), ny = Number(y);
    if (!target || !Number.isFinite(nx) || !Number.isFinite(ny)) return 'err.positionInvalid';
    target.x = Math.round(Math.min(0.97, Math.max(0.03, nx)) * 1000) / 1000;
    target.y = Math.round(Math.min(0.97, Math.max(0.03, ny)) * 1000) / 1000;
    game.seatingChanged();
  });

  adminOn('admin:table', ({ shape, action }) => {
    const state = store.state;
    const seats = state.table.seats;
    if (shape !== undefined || action === 'relayout') {
      if (shape !== undefined) {
        if (!TABLE_SHAPES.includes(shape)) return 'err.shapeUnknown';
        state.table.shape = shape;
      }
      const order = VL.seatOrder(state.table).map((x) => x.pid);
      state.table.seats = VL.tableLayout(state.table.shape, seats.length).map((pos, i) => ({ ...pos, pid: order[i] }));
    } else if (action === 'autofill') {
      const seated = new Set(seats.map((x) => x.pid));
      const free = state.players.filter((p) => !seated.has(p.id));
      for (const seat of VL.seatOrder(state.table)) if (!seat.pid && free.length) seats[seat.index].pid = free.shift().id;
    } else if (action === 'clear') {
      seats.forEach((x) => { x.pid = null; });
    } else {
      return 'err.actionUnknown';
    }
    game.seatingChanged();
  });

  adminOn('admin:turn', ({ action }) => {
    const state = store.state;
    const t = state.turn;
    if (state.phase !== 'running' || !VL.turnsOn(state)) return 'err.turnsOff';
    if (action === 'fixOrder') {
      if (!VL.seatingComplete(state)) return 'err.seatAllFirst';
      if (!state.startPlayerId) return 'err.drawFirst';
      game.beginConfirm(game.confirmFrom());
    } else if (action === 'skipConfirm') {
      if (t.status !== 'confirm') return 'err.nothingToConfirm';
      game.startTurns();
    } else if (action === 'next' || action === 'prev') {
      if (t.status !== 'running') return 'err.turnsNotRunning';
      game.stepTurn(action === 'next' ? 1 : -1);
    } else if (action === 'restartTimer') {
      if (t.status !== 'running') return 'err.turnsNotRunning';
      game.restartClock(t);
    } else if (action === 'combat' || action === 'combatEnd') {
      if (t.status !== 'running') return 'err.turnsNotRunning';
      if (!(state.settings.turnTimer > 0)) return 'err.noTimer';
      game.setCombat(action === 'combat');
    } else {
      return 'err.actionUnknown';
    }
  });
};
