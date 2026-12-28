// Discord provides channel-specific permissions. Tests may use plain objects.
function inspect(channel) {
    const me = channel?.guild?.members?.me;
    const permissions = me && channel.permissionsFor?.(me);
    if (!permissions) return { missing:[], optional:[], attach:true };
    const send = channel.isThread?.() ? "SendMessagesInThreads" : "SendMessages";
    const missing = ["ViewChannel",send,"EmbedLinks"].filter(flag=>!permissions.has(flag));
    const optional = ["AddReactions","ReadMessageHistory","AttachFiles"].filter(flag=>!permissions.has(flag));
    return {missing,optional,attach:!optional.includes("AttachFiles")};
}
function report(channel) {
    const {missing, optional} = inspect(channel);
    if (missing.length || optional.length)
        console.warn("Channel",channel.id,"missing permissions",...missing,...optional);
}
const attachments = source => source.appPermissions?.has?.("AttachFiles") ?? inspect(source.channel).attach;
module.exports = {inspect, report, attachments};
