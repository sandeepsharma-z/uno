export function observeSounds() {
  window.played = [];
  const clips = new WeakMap();
  const bytes = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function () {
    const data = await bytes.call(this);
    clips.set(data, this.url.split("/").pop());
    return data;
  };
  const decode = AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData = async function (data) {
    const buffer = await decode.call(this, data);
    clips.set(buffer, clips.get(data));
    return buffer;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    start.apply(this, args);
    if (this.context.state === "running" && clips.has(this.buffer)) window.played.push(clips.get(this.buffer));
  };
}
