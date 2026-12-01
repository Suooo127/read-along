const templates = {

  quiet_companion: {

    type:"presence",

    tone:"gentle",

    description:"quiet companionship"

  },

deep_presence:{

  type:"presence",

  tone:"gentle",

  description:"deep reading presence"

},

  memory_reflection: {

    type:"reflection",

    tone:"curious",

    description:"reflection from previous interest"

  },


  neutral: {

    type:"presence",

    tone:"neutral",

    description:"neutral message"

  }

};



function getTemplate(name){

  return templates[name] || null;

}


module.exports = {
  getTemplate,
  templates
};
