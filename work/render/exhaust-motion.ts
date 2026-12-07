const exhaustSpeed = 4;
const exhaustSizeFactor = .15;
const exhaustMinimumSpeed = 1.15;
const fullTurn = Math.PI*2;

function exhaustAngle(width: number,time: number,variation: number){
  return time*Math.max(exhaustMinimumSpeed,exhaustSpeed-width*exhaustSizeFactor)+variation*fullTurn;
}

export { exhaustAngle, exhaustSpeed, exhaustSizeFactor, exhaustMinimumSpeed, fullTurn };
