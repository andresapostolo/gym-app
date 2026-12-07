// Tu rutina semanal precargada. Se puede editar todo desde la app (pestaña Rutinas).
// days: 0 = domingo, 1 = lunes ... 6 = sábado

let n = 0;
const it = (exId, o = {}) => ({ uid: 'seed' + (n++), exId, sets: 3, reps: '10-12', rest: 90, note: '', ...o });

const warmLegs = () => [
  it('Bicycling_Stationary', { dur: 10 }),
  it('Standing_Hip_Circles')
];
const warmUpper = () => [
  it('Bicycling_Stationary', { dur: 15 }),
  it('Crunches', { sets: 3, reps: '20', rest: 45 }),
  it('Band_Pull_Apart')
];

export const SEED_ROUTINES = () => {
  n = 0;
  return [
    {
      id: 'r-piernas', name: 'Piernas y Hombros', days: [1, 4], color: '#c6f432', order: 1,
      items: [
        ...warmLegs(),
        it('Leg_Extensions', { reps: '12' }),
        it('Seated_Leg_Curl', { reps: '12' }),
        it('Leg_Press', { sets: 4, reps: '10-12', rest: 120 }),
        it('Calf_Press_On_The_Leg_Press_Machine', { sets: 4, reps: '15', rest: 60 }),
        it('Machine_Shoulder_Military_Press'),
        it('Side_Lateral_Raise', { reps: '12-15', rest: 60 }),
        it('Cable_Rear_Delt_Fly', { reps: '12-15', rest: 60 })
      ]
    },
    {
      id: 'r-pecho', name: 'Pecho y Bíceps', days: [2, 5], color: '#4cc9f0', order: 2,
      items: [
        ...warmUpper(),
        it('Barbell_Bench_Press_-_Medium_Grip', { sets: 4, reps: '8-10', rest: 120 }),
        it('Machine_Bench_Press'),
        it('Dumbbell_Bicep_Curl', { rest: 60 }),
        it('Hammer_Curls', { rest: 60 }),
        it('Standing_Biceps_Cable_Curl', { reps: '12', rest: 60 })
      ]
    },
    {
      id: 'r-espalda', name: 'Espalda y Tríceps', days: [3, 6], color: '#ff9f43', order: 3,
      items: [
        ...warmUpper(),
        it('Wide-Grip_Lat_Pulldown', { sets: 4 }),
        it('Seated_Cable_Rows'),
        it('One-Arm_Dumbbell_Row'),
        it('Triceps_Pushdown', { reps: '12', rest: 60 }),
        it('Triceps_Pushdown_-_Rope_Attachment', { reps: '12', rest: 60 }),
        it('Cable_Rope_Overhead_Triceps_Extension', { reps: '12', rest: 60 })
      ]
    }
  ];
};
