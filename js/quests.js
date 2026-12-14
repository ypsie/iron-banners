// Guided goals that hand out resources.
const b = (id, lvl) => (s) => s.buildings[id] >= lvl;

export const QUESTS = [
  { id: 'keep2',      text: 'Upgrade the Keep to level 2',        done: b('keep', 2),       reward: { wood: 200, stone: 200 } },
  { id: 'farm2',      text: 'Upgrade the Farm to level 2',        done: b('farm', 2),       reward: { wood: 150, stone: 100 } },
  { id: 'lumber2',    text: 'Upgrade the Lumber Camp to level 2', done: b('lumber', 2),     reward: { food: 150, stone: 100 } },
  { id: 'barracks',   text: 'Build the Barracks',                 done: b('barracks', 1),   reward: { food: 200, iron: 60 } },
  { id: 'train10',    text: 'Train 10 troops',                    done: (s) => s.stats.trained >= 10, reward: { food: 250, wood: 250 } },
  { id: 'win1',       text: 'Win your first battle',              done: (s) => s.stats.wins >= 1, reward: { food: 300, wood: 300, stone: 200, iron: 100 } },
  { id: 'range',      text: 'Build the Archery Range',            done: b('range', 1),      reward: { food: 300, wood: 300 } },
  { id: 'warehouse2', text: 'Upgrade the Warehouse to level 2',   done: b('warehouse', 2),  reward: { stone: 400, iron: 150 } },
  { id: 'mine',       text: 'Build the Iron Mine',                done: b('mine', 1),       reward: { iron: 250 } },
  { id: 'win5',       text: 'Win 5 battles',                      done: (s) => s.stats.wins >= 5, reward: { food: 800, wood: 800, stone: 600, iron: 300 } },
  { id: 'keep3',      text: 'Upgrade the Keep to level 3',        done: b('keep', 3),       reward: { wood: 900, stone: 900 } },
  { id: 'stables',    text: 'Build the Stables',                  done: b('stables', 1),    reward: { food: 800, iron: 400 } },
  { id: 'infirmary',  text: 'Build the Infirmary',                done: b('infirmary', 1),  reward: { food: 600, stone: 600 } },
  { id: 'lvl5',       text: 'Defeat a level 5 camp',              done: (s) => s.stats.bestWin >= 5, reward: { food: 2000, wood: 2000, stone: 1500, iron: 800 } },
  { id: 'keep5',      text: 'Upgrade the Keep to level 5',        done: b('keep', 5),       reward: { wood: 3000, stone: 3000, iron: 1000 } },
  { id: 'workshop',   text: 'Build the Siege Workshop',           done: b('workshop', 1),   reward: { wood: 2500, stone: 2000 } },
  { id: 'win25',      text: 'Win 25 battles',                     done: (s) => s.stats.wins >= 25, reward: { food: 6000, wood: 6000, stone: 5000, iron: 3000 } },
  { id: 'lvl10',      text: 'Defeat a level 10 camp',             done: (s) => s.stats.bestWin >= 10, reward: { food: 15000, wood: 15000, stone: 12000, iron: 8000 } },
  { id: 'keep10',     text: 'Upgrade the Keep to level 10',       done: b('keep', 10),      reward: { food: 20000, wood: 20000, stone: 20000, iron: 10000 } },
  { id: 'keep15',     text: 'Raise the Keep to level 15',         done: b('keep', 15),      reward: { iron: 50000 } },
];

export const claimable = (s) => QUESTS.filter((q) => !s.claimed.includes(q.id) && q.done(s));
