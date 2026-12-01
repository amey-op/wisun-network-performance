import powerData from './powerData.json';
// Turns raw numbers into plain-language verdicts. tone: good | ok | warn | bad | none
export const rslVerdict = (v) => v == null ? { label: 'No data', tone: 'none', text: 'Waiting for a reading.' }
  : v > -70 ? { label: 'Excellent', tone: 'good', text: 'The border router hears the node loud and clear.' }
  : v > -85 ? { label: 'Good', tone: 'good', text: 'A solid signal with comfortable margin.' }
  : v > -95 ? { label: 'Marginal', tone: 'warn', text: 'Working, but close to the radio’s limit. Small changes could cause losses.' }
  : { label: 'Weak', tone: 'bad', text: 'Very close to the limit — expect dropped packets. Consider more Tx power or a shorter distance.' };

export const pdrVerdict = (v) => v == null ? { label: 'No data', tone: 'none', text: 'Waiting for a reading.' }
  : v >= 95 ? { label: 'Excellent', tone: 'good', text: 'Almost every packet gets through — meets the 95% project target.' }
  : v >= 85 ? { label: 'Okay', tone: 'warn', text: 'Some packets need resending. Below the 95% target.' }
  : { label: 'Poor', tone: 'bad', text: 'Many packets are being lost.' };

export const etxVerdict = (v) => v == null ? { label: 'No data', tone: 'none', text: '' }
  : v <= 1.2 ? { label: 'Excellent', tone: 'good', text: 'Packets arrive on the first try.' }
  : v <= 2 ? { label: 'Fair', tone: 'warn', text: 'Packets often need a second try.' }
  : { label: 'Poor', tone: 'bad', text: 'Packets need many tries.' };

export const rttVerdict = (v) => v == null ? { label: 'No reply', tone: 'bad', text: 'The node is not answering pings.' }
  : v < 150 ? { label: 'Fast', tone: 'good', text: 'Normal for a Wi-SUN link.' }
  : v < 500 ? { label: 'Slowish', tone: 'warn', text: 'Higher than usual — often just the first ping after a quiet spell.' }
  : { label: 'Slow', tone: 'bad', text: 'Very slow response.' };

// peak (burst-top) current per TX power, measured with the Energy Profiler (see power_analysis/POWER_ANALYSIS.md)
export const MA = Object.fromEntries(powerData.by_power.map((p) => [p.tx, p.peak]));
export const MA_REF = MA[20];
export const maSaving = (dbm) => (MA[dbm] == null ? null : Math.round((1 - MA[dbm] / MA_REF) * 1000) / 10);
export const txVerdict = (dbm) => dbm == null ? { label: 'Unknown', tone: 'none', text: 'Not read from the node yet.' }
  : dbm >= 18 ? { label: 'High power', tone: 'warn', text: 'Maximum reach, but uses the most energy and can add interference.' }
  : dbm >= 12 ? { label: 'Balanced', tone: 'good', text: 'A good middle ground for most links.' }
  : dbm >= 10 ? { label: 'Economy', tone: 'good', text: 'Saves energy; fine when the signal is strong.' }
  : { label: 'Very low', tone: 'warn', text: 'Lowest energy use, but short range — may struggle at distance.' };
