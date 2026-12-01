function createNarrative(
  reflection
){

  return reflection.map(
    item=>{

      return {

        version:
          item.version,

        narrative:
          `Flo 在版本 v${item.version} 的成长中，逐渐形成了新的行为倾向。${item.reflection}`

      };

    }
  );

}


module.exports={
  createNarrative
};
