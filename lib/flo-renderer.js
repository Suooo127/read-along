const {
  getTemplate
}=require("./flo-template");

const messages = {

quiet_companion:
"我在这里陪你读了一会儿。",

deep_presence:
"这一段我们好像一起停留了比较久。",

memory_reflection:
"我记得你之前在这里停留过，这一段好像吸引了你。",

neutral:
"我在。"

};

function renderMessage(composed){

  if(!composed || composed.type === "none"){

    return null;

  }


  const template =
    getTemplate(composed.template);


  if(!template){

    return null;

  }

const variables =
  composed.variables || {};


let text =
  messages[composed.template] || "";

if(
composed.template === "deep_presence"
){
console.log("🔥 HIT DEEP PRESENCE");
text =
"这一段我们好像一起停留了比较久。";

}

if(
composed.template === "memory_reflection"
){

if(
variables.reflectionHint
){

text =
variables.reflectionHint;

if(
variables.readingInsight
&&
variables.readingInsight.type === "deep_stay"
){

text +=
" 而且这一段似乎让我们停留了比较久。";

}

}

}

return {

  type: template.type,

  text,

  variables

};

}


module.exports = {
  renderMessage
};
