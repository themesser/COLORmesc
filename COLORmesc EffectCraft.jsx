// COLORmesc for EffectCraft — independent host adaptation, 2.4.2-ec.2
/* Open and activate a composition, then run this script.
   Only the active composition is edited; nested compositions are not traversed.
   Hex matching uses rounded 8-bit RGB values; alpha is preserved. */
(function (host) {
    var VERSION = "2.4.2-ec.2";
    function layerColorGroups(layer) {
        var groups = [], names = ["ADBE Effect Parade", "ADBE Root Vectors Group"];
        for (var i = 0; i < names.length; i++) {
            var group = layer.property(names[i]);
            if (group) { groups.push(group); }
        }
        var text = layer.property("ADBE Text Properties");
        if (text) {
            // Source Text is a named property: don't rely on numProperties.
            var source = text.property("ADBE Text Document");
            var animators = text.property("ADBE Text Animators");
            if (source) { groups.push(source); }
            if (animators) { groups.push(animators); }
        }
        return groups;
    }
    function textRanges(doc, stats) {
        var ranges = [];
        if (!doc.text.length) { return ranges; }
        try {
            // Native ExtendScript methods need not have typeof === "function".
            for (var i = 0; i < doc.text.length; i++) { ranges.push(doc.characterRange(i, i + 1)); }
            return ranges;
        } catch (error) {
            if (stats) { stats.oldText++; }
            return [doc];
        }
    }
    var controlMarker = "Replace Colors: generated control";
    function allowedColor(property) {
        if (property.matchName === "ADBE Vector Fill Color" ||
            property.matchName === "ADBE Vector Stroke Color" ||
            property.matchName === "ADBE Text Fill Color" ||
            property.matchName === "ADBE Text Stroke Color") { return true; }
        var parent = property.parentProperty;
        while (parent) {
            if (parent.isEffect === true || parent.matchName === "ADBE Effect Parade") { return true; }
            parent = parent.parentProperty;
        }
        return false;
    }
    function parseHex(input) {
        var s = input.replace(/^\s+|\s+$/g, "").replace(/^#/, "");
        if (/^[0-9a-f]{3}$/i.test(s)) {
            s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
        }
        if (!/^[0-9a-f]{6}$/i.test(s)) { return null; }
        return [parseInt(s.substr(0, 2), 16) / 255,
                parseInt(s.substr(2, 2), 16) / 255,
                parseInt(s.substr(4, 2), 16) / 255];
    }
    function matches(value, target) {
        if (!value || value.length < 3) { return false; }
        for (var i = 0; i < 3; i++) {
            if (value[i] < 0 || value[i] > 1 ||
                Math.round(value[i] * 255) !== Math.round(target[i] * 255)) { return false; }
        }
        return true;
    }
    function replaceText(doc, from, to, stats) {
        // Character ranges avoid changing unrelated colors in mixed-style text.
        var ranges = textRanges(doc, stats);
        var changed = false;
        for (var c = 0; c < ranges.length; c++) {
            var range = ranges[c];
            if (range.applyFill === true && matches(range.fillColor, from)) {
                range.fillColor = to.slice(0);
                changed = true;
            }
            if (range.applyStroke === true && matches(range.strokeColor, from)) {
                range.strokeColor = to.slice(0);
                changed = true;
            }
        }
        return changed;
    }
    function matchExpression(from) {
        return "function matches(c) { var t = [" + from.join(",") + "]; " +
            "for (var i=0;i<3;i++) { if(c[i]<0 || c[i]>1 || Math.round(c[i]*255)!=Math.round(t[i]*255)) return false; } return true; }\n";
    }
    function controllerExpression(controller) {
        // Unique names keep references stable when layers are reordered.
        if (controller.effect) { return (controller.comp ? "comp(" + quote(controller.comp) + ")" : "thisComp") + ".layer(" + quote(controller.name) + ").effect(" + quote(controller.effect) + ")(1)"; }
        if (controller.swatch) {
            return 'thisComp.layer("' + controller.name + '").content("' + controller.swatch +
                '").content("ADBE Vector Graphic - Fill")("ADBE Vector Fill Color")';
        }
        return 'thisComp.layer("' + controller.name + '").effect("Color Control")(1)';
    }
    function setExpression(property, expression) {
        var previous = property.expression;
        var wasEnabled = property.expressionEnabled;
        try {
            property.expression = expression;
            property.expressionEnabled = true;
            if (property.expressionError) { throw new Error(property.expressionError); }
        } catch (error) {
            property.expression = previous;
            property.expressionEnabled = wasEnabled;
            throw error;
        }
    }
    function isPaletteLink(property) {
        return property.expression && property.expression.indexOf("// Replace Colors swatch") === 0;
    }
    function colorLinkExpression(controller) {
        return "// Replace Colors swatch\nvar linked="+controllerExpression(controller)+";[linked[0],linked[1],linked[2],value[3]];";
    }
    function replacementExpression(previous,from,controller,animated) {
        if(!animated)return colorLinkExpression(controller);
        // Keep the previous mapping for nonmatching animated colors. Evaluate it
        // in a private scope, so its variables don't overwrite the new mapping.
        return "// Replace Colors swatch\nvar original=(function(){return eval("+quote(previous)+");})();\n"+
            matchExpression(from)+"var linked="+controllerExpression(controller)+";\n"+
            "matches(original)?[linked[0],linked[1],linked[2],original[3]]:original;";
    }
    function walkColorProperties(group,callback) {
        if(!group)return;
        if(group.propertyType===PropertyType.PROPERTY) {
            if(group.propertyValueType===PropertyValueType.COLOR&&allowedColor(group))callback(group);
            return;
        }
        for(var i=1;i<=group.numProperties;i++)walkColorProperties(group.property(i),callback);
    }
    function unlinkProperty(property,time) {
        if(!property.expressionEnabled||!isPaletteLink(property))return false;
        var current=property.valueAtTime(time,false),keys=[],oldExpression=property.expression;
        for(var i=1;i<=property.numKeys;i++)keys.push(property.valueAtTime(property.keyTime(i),false));
        try {
            property.expression="";property.expressionEnabled=false;
            if(keys.length){for(i=0;i<keys.length;i++)property.setValueAtKey(i+1,keys[i]);property.setValueAtTime(time,current);}
            else property.setValue(current);
        } catch(error){property.expression=oldExpression;property.expressionEnabled=true;throw error;}
        return true;
    }
    function unlinkCompColors() {
        var comp=activeComp(),changed=0,errors=0;
        for(var l=1;l<=comp.numLayers;l++) {
            var layer=comp.layer(l);
            if(layer.comment===pickerMarker||layer.comment===paletteMarker)continue;
            var locked=layer.locked;layer.locked=false;
            try {
                var groups=layerColorGroups(layer);
                for(var g=0;g<groups.length;g++)walkColorProperties(groups[g],function(p){
                    try{if(unlinkProperty(p,comp.time))changed++;}catch(e){errors++;}
                });
            } finally{layer.locked=locked;}
        }
        setStatus(changed+" links removed; current colors retained"+(errors?"; "+errors+" errors":""));
    }
    function textMatches(doc, from, flags, stats) {
        var ranges = textRanges(doc, stats);
        for (var i = 0; i < ranges.length; i++) {
            var r = ranges[i];
            if (r.applyFill === true && matches(r.fillColor, from)) {
                flags.fill = true;
                if (r === doc) { flags.fillAll = true; }
                else { if (!flags.fillIndices) { flags.fillIndices = []; } flags.fillIndices.push(i); }
            }
            if (r.applyStroke === true && matches(r.strokeColor, from)) {
                flags.stroke = true;
                if (r === doc) { flags.strokeAll = true; }
                else { if (!flags.strokeIndices) { flags.strokeIndices = []; } flags.strokeIndices.push(i); }
            }
        }
    }
    function linkText(layer, flags, from, controller, stats) {
        var kinds = ["fill", "stroke"];
        for (var i = 0; i < kinds.length; i++) {
            var kind = kinds[i];
            if (!flags[kind]) { continue; }
            var animator = null;
            var animatorIndex = 0;
            var animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
            try {
                animator = animators.addProperty("ADBE Text Animator");
                animatorIndex = animator.propertyIndex;
                animator.name = "Linked " + kind + " color";
                var color = animator.property("ADBE Text Animator Properties").addProperty(
                    kind === "fill" ? "ADBE Text Fill Color" : "ADBE Text Stroke Color");
                setExpression(color, "// Replace Colors swatch\n" + controllerExpression(controller));
                animator = animators.property(animatorIndex);
                var selectors = animator.property("ADBE Text Selectors");
                while (selectors.numProperties) { selectors.property(1).remove(); }
                var selector = selectors.addProperty("ADBE Text Expressible Selector");
                var indices = flags[kind + "Indices"] || [];
                var fallback = flags[kind + "All"] || !indices.length ? "amount=100;" :
                    "var indices=[" + indices.join(",") + "];for(var j=0;j<indices.length;j++){if(indices[j]==textIndex-1){amount=100;break;}}";
                setExpression(selector.property("ADBE Text Expressible Amount"), matchExpression(from) +
                    "var amount=0;try{var s=text.sourceText.getStyleAt(textIndex-1,time);" +
                    "amount=(s." + (kind === "fill" ? "applyFill" : "applyStroke") + " && matches(s." +
                    kind + "Color))?100:0;}catch(e){" + fallback + "}\namount;");
                stats.changed++;
            } catch (error) {
                if (animatorIndex) {
                    try { animators.property(animatorIndex).remove(); } catch (cleanupError) {}
                }
                stats.detail = error.toString();
                stats.errors++;
            }
        }
    }
    function scan(group, from, to, stats, controller, textFlags) {
        var leaf = group.propertyType === PropertyType.PROPERTY;
        for (var i = 1; i <= (leaf ? 1 : group.numProperties); i++) {
            var p = leaf ? group : group.property(i);
            try {
                if (p.propertyType !== PropertyType.PROPERTY) {
                    scan(p, from, to, stats, controller, textFlags);
                    continue;
                }
                var isColor = p.propertyValueType === PropertyValueType.COLOR;
                var isText = p.propertyValueType === PropertyValueType.TEXT_DOCUMENT;
                if (!(isColor && allowedColor(p)) && !isText) { continue; }
                if (p.expressionEnabled) {
                    if(isColor&&isPaletteLink(p)&&matches(p.value,from)) {
                        if(!stats.replacementController){var replacementSwatch=findOrAddSwatch(to),replacementComp=activeComp();stats.replacementController=localController(replacementComp,replacementSwatch,ensureController(replacementComp,replacementSwatch));}
                        setExpression(p,replacementExpression(p.expression,from,stats.replacementController,p.numKeys>0));
                        stats.changed++;
                    } else if(!isPaletteLink(p)) { stats.expressions++; }
                    continue;
                }
                var keys = p.numKeys;
                for (var k = keys ? 1 : 0; k <= keys; k++) {
                    var value = keys ? p.keyValue(k) : p.value;
                    var changed = false;
                    if (isColor && matches(value, from)) {
                        value = [to[0], to[1], to[2], value[3]];
                        changed = true;
                    } else if (isText) {
                        changed = replaceText(value, from, to, stats);
                    }
                    if (changed) {
                        if (keys) { p.setValueAtKey(k, value); }
                        else { p.setValue(value); }
                        stats.changed++;
                    }
                }
            } catch (error) { stats.errors++; }
        }
    }
    function run(from,to) {
        ensureProjectPalette();
        var comp=activeComp(),stats={changed:0,expressions:0,oldText:0,errors:0},layers=[],solids={};
        for(var i=1;i<=comp.numLayers;i++) {
            var candidate=comp.layer(i);
            if(candidate.comment!==controlMarker&&candidate.comment!==paletteMarker&&candidate.comment!==pickerMarker)layers.push(candidate);
        }
        for(i=0;i<layers.length;i++) {
            var layer=layers[i],locked=layer.locked;layer.locked=false;
            try {
                var groups=layerColorGroups(layer);
                for(var g=0;g<groups.length;g++)scan(groups[g],from,to,stats);
                if(layer instanceof AVLayer&&layer.source instanceof FootageItem&&layer.source.mainSource instanceof SolidSource&&matches(layer.source.mainSource.color,from)) {
                    var effects=layer.property("ADBE Effect Parade");
                    if(effects&&(effects.property("Linked solid color")||effects.property("Palette solid color")))continue;
                    var source=layer.source,id="solid"+source.id;
                    if(!solids[id]) {
                        var temporary=comp.layers.addSolid(to.slice(0),source.name+" (recolored)",source.width,source.height,source.pixelAspect,source.duration);
                        solids[id]=temporary.source;temporary.remove();
                    }
                    layer.replaceSource(solids[id],false);stats.changed++;
                }
            } catch(error){stats.errors++;stats.detail=error.toString();}finally{layer.locked=locked;}
        }
        var message="Replaced "+stats.changed+" color values in "+comp.name+".";
        if(stats.replacementController)message+="\nLinked colors remain connected to the replacement swatch.";
        if(stats.expressions)message+="\nPreserved "+stats.expressions+" user expressions.";
        if(stats.oldText)message+="\nOlder text API: whole-layer text styling used.";
        if(stats.errors)message+="\n"+stats.errors+" errors: "+stats.detail;
        alert(message);
    }
    // Compare property RGB at the playhead; one swatch per unique 8-bit hex.
    var paletteMarker = "Replace Colors: generated palette";
    function addPaletteColor(value, palette) {
        if (!value || value.length < 3 || (value.length > 3 && value[3] <= 0)) { return; }
        var rgb = [], hex = "#";
        for (var i = 0; i < 3; i++) {
            if (!isFinite(value[i])) { return; }
            var channel = Math.round(Math.max(0, Math.min(1, value[i])) * 255);
            rgb.push(channel / 255);
            var part = channel.toString(16).toUpperCase();
            hex += part.length === 1 ? "0" + part : part;
        }
        if (!palette.seen[hex]) {
            palette.seen[hex] = true;
            palette.colors.push({hex: hex, rgb: rgb});
        }
    }
    function collectTextColors(doc, palette) {
        var ranges = textRanges(doc, palette);
            for (var i = 0; i < ranges.length; i++) {
                var range = ranges[i];
                if (range.applyFill === true) { addPaletteColor(range.fillColor, palette); }
                if (range.applyStroke === true) { addPaletteColor(range.strokeColor, palette); }
            }
    }
    function positiveProperty(group, name, time) {
        var property = group.property(name);
        return !property || property.valueAtTime(time, false) > 0;
    }
    function paletteGroupVisible(group, time) {
        // Contents containers have no eye switch; never skip them for enabled=false.
        if (group.canSetEnabled === true && group.enabled === false) { return false; }
        if (group.matchName && /\/enabled$/.test(group.matchName)) {
            if (group.enabled === false) { return false; }
            var prefix = group.matchName.substring(0, group.matchName.indexOf("/"));
            if (!positiveProperty(group, prefix + "/opacity", time)) { return false; }
        }
        switch (group.matchName) {
        case "ADBE Vector Graphic - Fill":
        case "ADBE Vector Graphic - G-Fill":
            return positiveProperty(group, "ADBE Vector Fill Opacity", time);
        case "ADBE Vector Graphic - Stroke":
        case "ADBE Vector Graphic - G-Stroke":
            return positiveProperty(group, "ADBE Vector Stroke Opacity", time) &&
                positiveProperty(group, "ADBE Vector Stroke Width", time);
        case "ADBE Vector Group":
            var transform = group.property("ADBE Vector Transform Group");
            return !transform || positiveProperty(transform, "ADBE Vector Group Opacity", time);
        }
        return true;
    }
    function collectPaletteProperties(group, time, palette) {
        var leaf = group.propertyType === PropertyType.PROPERTY;
        for (var i = 1; i <= (leaf ? 1 : group.numProperties); i++) {
            try {
                var p = leaf ? group : group.property(i);
                if (p.propertyType !== PropertyType.PROPERTY) {
                    if (paletteGroupVisible(p, time)) { collectPaletteProperties(p, time, palette); }
                } else if (p.propertyValueType === PropertyValueType.COLOR && allowedColor(p)) {
                    addPaletteColor(p.valueAtTime(time, false), palette);
                } else if (p.propertyValueType === PropertyValueType.TEXT_DOCUMENT) {
                    collectTextColors(p.valueAtTime(time, false), palette);
                }
            } catch (error) { palette.errors++; }
        }
    }
    function collectCompPalette(comp) {
        var palette = {colors: [], seen: {}, errors: 0, oldText: 0};
        for (var l = 1; l <= comp.numLayers; l++) {
            var layer = comp.layer(l);
            if (layer.comment === paletteMarker || layer.comment === controlMarker || layer.comment === pickerMarker) { continue; }
            var groups = layerColorGroups(layer);
            for (var g = 0; g < groups.length; g++) {
                var group = groups[g];
                if (group.propertyType === PropertyType.PROPERTY || paletteGroupVisible(group, comp.time)) { collectPaletteProperties(group, comp.time, palette); }
            }
            if (layer instanceof AVLayer && layer.source instanceof FootageItem &&
                layer.source.mainSource instanceof SolidSource) {
                // A linked solid is displayed through its Fill effect, already scanned.
                var effects = layer.property("ADBE Effect Parade");
                var linkedFill = effects ? effects.property("Linked solid color") : null;
                if (!linkedFill || !linkedFill.enabled) { addPaletteColor(layer.source.mainSource.color, palette); }
            }
        }
        return palette;
    }
    function clamp(x) { return Math.max(0, Math.min(1, x)); }
    function aseRGB(model, c) {
        if (model === "RGB ") { return [clamp(c[0]), clamp(c[1]), clamp(c[2])]; }
        if (model === "Gray") { var g = clamp(c[0]); return [g, g, g]; }
        if (model === "CMYK") {
            var k = 1 - clamp(c[3]);
            return [(1-clamp(c[0]))*k, (1-clamp(c[1]))*k, (1-clamp(c[2]))*k];
        }
        // Lab D50 to sRGB, with gamut clipping.
        function inverse(t) { return t > 6/29 ? t*t*t : (t-4/29)*108/841; }
        function gamma(t) { return clamp(t <= 0.0031308 ? 12.92*t : 1.055*Math.pow(t, 1/2.4)-0.055); }
        var f = (c[0]*100+16)/116;
        var x = 0.96422*inverse(f+c[1]/500), y = inverse(f), z = 0.82521*inverse(f-c[2]/200);
        return [gamma(3.1338561*x-1.6168667*y-0.4906146*z),
            gamma(-0.9787684*x+1.9161415*y+0.0334540*z),
            gamma(0.0719453*x-0.2289914*y+1.4052427*z)];
    }
    function parseASE(data) {
        var pos = 0, end = data.length, swatches = [], skipped = 0, converted = 0;
        function need(n) { if (pos+n > end) { throw new Error("Truncated or invalid ASE file."); } }
        function readByte() { need(1); return data.charCodeAt(pos++) & 255; }
        function u16() { return readByte()*256+readByte(); }
        function u32() { return u16()*65536+u16(); }
        function str(n) { need(n); var s = data.substr(pos,n); pos += n; return s; }
        function float32() {
            var bits = u32(), sign = bits >= 2147483648 ? -1 : 1;
            var exponent = Math.floor(bits/8388608)%256, fraction = bits%8388608;
            if (exponent === 255) { throw new Error("Invalid ASE color channel."); }
            return sign * (exponent ? (1+fraction/8388608)*Math.pow(2, exponent-127) : fraction*Math.pow(2,-149));
        }
        if (str(4) !== "ASEF" || u16() !== 1) { throw new Error("Expected an Adobe Swatch Exchange v1 file."); }
        u16();
        var blocks = u32();
        for (var i=0; i<blocks; i++) {
            var type = u16(), length = u32();
            need(length); end = pos+length;
            if (type === 1) {
                var units = u16(), name = "";
                if (!units) { throw new Error("Invalid ASE swatch name."); }
                for (var j=0; j<units-1; j++) { name += String.fromCharCode(u16()); }
                if (u16() !== 0) { throw new Error("Invalid ASE swatch name terminator."); }
                var model = str(4), channels = model === "CMYK" ? 4 : model === "Gray" ? 1 :
                    model === "RGB " || model === "LAB " ? 3 : 0;
                if (channels) {
                    var values = [];
                    for (j=0; j<channels; j++) { values.push(float32()); }
                    u16(); // Spot/global/process designation.
                    swatches.push({name:name, rgb:aseRGB(model,values)});
                    if (model === "CMYK" || model === "LAB ") { converted++; }
                } else { skipped++; }
            }
            pos = end; end = data.length;
        }
        return {swatches:swatches, skipped:skipped, converted:converted};
    }
    function aseHex(rgb) {
        var s = "#";
        for (var i=0; i<3; i++) { s += ("0"+Math.round(rgb[i]*255).toString(16)).slice(-2); }
        return s.toUpperCase();
    }
    var swatches = [], activeSwatch = null, statusLabel;
    function newSwatch(rgb, name, id) {
        return {id: id || "s" + (new Date().getTime()) + "_" + Math.floor(Math.random()*1000000), rgb:rgb.slice(0,3), name:name || ""};
    }
    var storeMarker="Replace Colors: project palette v1";
    var swatchMarker="RC2_SWATCH|",retiredMarker="RC2_RETIRED|",pickerMarker="RC2_PICKER";
    var loadedProject=null,loadedStoreId=0;
    function projectIdentity(){var file=app.project.file;return file?String(file.fsName):"unsaved";}
    function findPaletteComp(create) {
        if(!app.project){if(create)throw Error("Open a project first.");return null;}
        var names={};
        for(var i=1;i<=app.project.numItems;i++) {
            var item=app.project.item(i);names["$"+item.name]=true;
            if(item instanceof CompItem&&item.comment===storeMarker)return item;
        }
        if(!create)return null;
        var name="Replace Colors - Palette",suffix=2;
        while(names["$"+name])name="Replace Colors - Palette "+suffix++;
        var comp=app.project.items.addComp(name,320,180,1,1,25);comp.comment=storeMarker;
        return comp;
    }
    function storedSwatchLayer(comp,id) {
        for(var i=1;i<=comp.numLayers;i++) {
            var layer=comp.layer(i),parts=layer.comment.split("|");
            if((parts[0]==="RC2_SWATCH"||parts[0]==="RC2_RETIRED")&&parts[1]===id)return layer;
        }
        return null;
    }
    function writeStoredSwatch(comp,swatch,index) {
        var layer=storedSwatchLayer(comp,swatch.id);
        if(!layer){layer=comp.layers.addNull(1);layer.name="RC_"+swatch.id;layer.guideLayer=true;layer.shy=true;}
        var locked=layer.locked;layer.locked=false;
        try {
            var effects=layer.property("ADBE Effect Parade"),effect=effects.property("Color");
            if(!effect){effect=effects.addProperty("ADBE Color Control");effect.name="Color";}
            var p=effect.property(1);
            if(p.numKeys||p.expressionEnabled)throw Error("Palette color is animated: "+layer.name);
            p.setValue([swatch.rgb[0],swatch.rgb[1],swatch.rgb[2],1]);
            if(index!==null)layer.comment=swatchMarker+swatch.id+"|"+index+"|"+encodeURIComponent(swatch.name);
            return layer;
        } finally{layer.locked=locked;}
    }
    function savePalette() {
        try {
            var comp=findPaletteComp(true),ids={};
            for(var i=0;i<swatches.length;i++){ids["$"+swatches[i].id]=true;writeStoredSwatch(comp,swatches[i],i);}
            for(i=1;i<=comp.numLayers;i++) {
                var layer=comp.layer(i),parts=layer.comment.split("|");
                // Keep deleted controllers so existing expressions retain their color.
                if(parts[0]==="RC2_SWATCH"&&!ids["$"+parts[1]])layer.comment=retiredMarker+parts[1];
            }
            loadedProject=projectIdentity();loadedStoreId=comp.id;
        } finally{}
    }
    function loadPalette() {
        var comp=findPaletteComp(false),loaded=[];
        if(comp) {
            for(var i=1;i<=comp.numLayers;i++) {
                var layer=comp.layer(i),parts=layer.comment.split("|");if(parts[0]!=="RC2_SWATCH")continue;
                var effect=layer.property("ADBE Effect Parade").property("Color");
                if(!effect)throw Error("Missing palette Color Control: "+layer.name);
                var swatch=newSwatch(effect.property(1).value,decodeURIComponent(parts[3]||""),parts[1]);
                loaded.push({order:parseInt(parts[2],10),swatch:swatch});
            }
            loaded.sort(function(a,b){return a.order-b.order;});
        }
        swatches=[];activeSwatch=null;
        if(comp){for(var j=0;j<loaded.length;j++)swatches.push(loaded[j].swatch);}
        else{for(j=0;j<7;j++)swatches.push(newSwatch([0,0,0],""));}
        loadedProject=projectIdentity();loadedStoreId=comp?comp.id:0;
    }
    function ensureProjectPalette() {
        var comp=findPaletteComp(false),id=comp?comp.id:0;
        if(loadedProject!==projectIdentity()||id!==loadedStoreId){loadPalette();renderPalette();return true;}
        return false;
    }
    function projectExpressions() {
        var result=[],failed=false;
        function visit(group) {
            if(!group)return;
            try {
                if(group.propertyType===PropertyType.PROPERTY){
                    // Keep disabled expressions too: they may be enabled again.
                    if(group.canSetExpression&&group.expression)result.push(group.expression);
                } else for(var p=1;p<=group.numProperties;p++)visit(group.property(p));
            } catch(error){failed=true;}
        }
        var named=["ADBE Transform Group","ADBE Text Properties","ADBE Root Vectors Group",
            "ADBE Layer Styles","ADBE Audio Group","ADBE Camera Options Group",
            "ADBE Light Options Group","ADBE Material Options Group","ADBE Layer Overrides"];
        for(var i=1;i<=app.project.numItems;i++) {
            var comp=app.project.item(i);if(!(comp instanceof CompItem))continue;
            for(var l=1;l<=comp.numLayers;l++) {
                var layer=comp.layer(l);visit(layer);
                for(var n=0;n<named.length;n++)try{visit(layer.property(named[n]));}catch(error){failed=true;}
            }
        }
        return {items:result,failed:failed};
    }
    function cleanupPalette() {
        ensureProjectPalette();
        var store=findPaletteComp(false);
        if(!store){setStatus("No stored palette to clean.");return;}
        var expressions=projectExpressions(),removed=0,kept=0,ids={};
        for(var i=0;i<swatches.length;i++)ids["$"+swatches[i].id]=true;
        if(expressions.failed)throw Error("Cleanup cancelled: some expressions could not be inspected.");
        function mentioned(text,name) {
            return text.indexOf(name)>=0||text.indexOf(quote(name))>=0;
        }
        // Remove unused local bridges first, so they don't retain retired source
        // controllers forever. Existing user properties and effects are untouched.
        for(i=1;i<=app.project.numItems;i++) {
            var comp=app.project.item(i);if(!(comp instanceof CompItem)||comp===store)continue;
            for(var l=1;l<=comp.numLayers;l++) {
                var layer=comp.layer(l);if(layer.comment!==controlMarker)continue;
                var effects=layer.property("ADBE Effect Parade"),locked=layer.locked;layer.locked=false;
                try {
                    for(var e=effects.numProperties;e>=1;e--) {
                        var effect=effects.property(e),id=effect.name.substring(3);
                        if(effect.matchName!=="ADBE Color Control"||effect.name.indexOf("RC_")!==0||ids["$"+id])continue;
                        var used=false;
                        var bridgeExpression=effect.property(1).expression;
                        for(var r=0;r<expressions.items.length;r++) {
                            if(expressions.items[r]===bridgeExpression)continue;
                            if(mentioned(expressions.items[r],effect.name)){used=true;break;}
                        }
                        if(!used)effect.remove();
                    }
                } finally{layer.locked=locked;}
            }
        }
        expressions=projectExpressions();
        if(expressions.failed)throw Error("Cleanup cancelled: some expressions could not be inspected.");
        for(l=store.numLayers;l>=1;l--) {
            layer=store.layer(l);var parts=layer.comment.split("|");
            if(parts[0]!=="RC2_RETIRED"||ids["$"+parts[1]])continue;
            used=false;
            for(r=0;r<expressions.items.length;r++) {
                var text=expressions.items[r];
                if(mentioned(text,layer.name)||mentioned(text,parts[1])){used=true;break;}
                // Dynamic layer lookups cannot be proved unused: preserve them.
                if(text.indexOf("layer(")>=0&&text.indexOf('"RC_')<0&&text.indexOf("'RC_")<0){used=true;break;}
            }
            if(used){kept++;continue;}
            layer.locked=false;layer.remove();removed++;
        }
        setStatus(removed+" unused stored colors removed; "+kept+" retained for existing expressions.");
    }
    function ensureController(comp,swatch) {
        savePalette();
        var store=findPaletteComp(false),layer=storedSwatchLayer(store,swatch.id);
        return {comp:store.name,name:layer.name,effect:"Color"};
    }
    function localController(comp,swatch,central) {
        var layer=null;
        for(var l=1;l<=comp.numLayers;l++)if(comp.layer(l).comment===controlMarker){layer=comp.layer(l);break;}
        if(!layer){layer=comp.layers.addNull(comp.duration);layer.name="color control";layer.comment=controlMarker;layer.guideLayer=true;layer.shy=true;layer.selected=false;}
        var locked=layer.locked;layer.locked=false;
        try {
            var effects=layer.property("ADBE Effect Parade"),name="RC_"+swatch.id;
            var effect=effects.property(name);
            if(!effect){effect=effects.addProperty("ADBE Color Control");effect.name=name;}
            setExpression(effect.property(1),"// Replace Colors swatch\n"+controllerExpression(central));
            return {name:layer.name,effect:name};
        } finally {layer.locked=locked;}
    }
    function setStatus(message) { statusText=message;if(statusLabel){statusLabel.text=message;renderPalette();} }
    function activeComp() {
        var comp=app.project&&app.project.activeItem;
        if(!(comp instanceof CompItem)||comp.comment===storeMarker)throw Error("Open and activate an artwork composition first.");
        return comp;
    }
    function quote(value) { return '"'+value.replace(/\\/g,"\\\\").replace(/"/g,'\\"').replace(/\r/g,"\\r").replace(/\n/g,"\\n")+'"'; }
    function syncSwatch(swatch) {
        var store=findPaletteComp(false);
        if(store)writeStoredSwatch(store,swatch,null);
        if(!app.project)return;
        var updates=[];
        // Validate every affected controller before changing the project.
        for(var i=1;i<=app.project.numItems;i++) {
            var comp=app.project.item(i);if(!(comp instanceof CompItem))continue;
            for(var l=1;l<=comp.numLayers;l++) {
                var layer=comp.layer(l);if(layer.comment!==controlMarker)continue;
                var effect=layer.property("ADBE Effect Parade").property("RC_"+swatch.id);
                if(effect) {
                    var property=effect.property(1);
                    if(property.expressionEnabled&&property.expression.indexOf("// Replace Colors swatch")===0)continue;
                    if(property.numKeys||property.expressionEnabled)throw Error("A linked controller is animated; edit it in the timeline.");
                    updates.push({layer:layer,property:property,previous:property.value});
                }
            }
        }
        var applied=0;
        try {
            for(var j=0;j<updates.length;j++) {
                var update=updates[j],locked=update.layer.locked;update.layer.locked=false;
                try{update.property.setValue([swatch.rgb[0],swatch.rgb[1],swatch.rgb[2],1]);applied++;}
                finally{update.layer.locked=locked;}
            }
        } catch(error) {
            for(j=0;j<applied;j++) {
                update=updates[j];locked=update.layer.locked;update.layer.locked=false;
                try{update.property.setValue(update.previous);}finally{update.layer.locked=locked;}
            }
            throw error;
        }
    }
    // EffectCraft has no Adobe Edit Value command (2240). This dialog uses
    // only its supported ScriptUI API and never creates a helper layer.
    function picker(rgb) {
        var dialog=new Window("dialog","COLORmesc — Color");
        dialog.orientation="column";dialog.alignChildren=["fill","top"];dialog.margins=12;
        var preview=dialog.add("image",undefined,paletteIcon("swatch",rgb));
        preview.preferredSize=[40,40];
        var hexRow=dialog.add("group");hexRow.add("statictext",undefined,"Hex");
        var hex=hexRow.add("edittext",undefined,aseHex(rgb));hex.characters=9;
        var channels=[],fields=[],current=rgb.slice(0),accepted=false,updating=false;
        function updatePreview(){preview.image=paletteIcon("swatch",current);}
        function fromSliders(){
            if(updating)return;updating=true;
            for(var i=0;i<3;i++){var n=Math.round(channels[i].value);current[i]=n/255;fields[i].text=String(n);}
            hex.text=aseHex(current);updatePreview();updating=false;
        }
        for(var i=0;i<3;i++){
            var row=dialog.add("group");row.add("statictext",undefined,["R","G","B"][i]);
            var slider=row.add("slider",undefined,Math.round(rgb[i]*255),0,255);slider.preferredSize=[180,20];
            var field=row.add("edittext",undefined,String(Math.round(rgb[i]*255)));field.characters=3;
            channels.push(slider);fields.push(field);slider.onChanging=slider.onChange=fromSliders;
            (function(index){field.onChange=function(){var v=Number(this.text);if(isNaN(v))v=current[index]*255;channels[index].value=Math.max(0,Math.min(255,v));fromSliders();};})(i);
        }
        hex.onChange=function(){var color=parseHex(this.text);if(!color){this.text=aseHex(current);return;}updating=true;current=color.slice(0,3);for(var i=0;i<3;i++){channels[i].value=Math.round(current[i]*255);fields[i].text=String(Math.round(current[i]*255));}hex.text=aseHex(current);updatePreview();updating=false;};
        var buttons=dialog.add("group");
        buttons.add("button",undefined,"Cancel",{name:"cancel"}).onClick=function(){dialog.close(0);};
        buttons.add("button",undefined,"OK",{name:"ok"}).onClick=function(){hex.onChange();accepted=true;dialog.close(1);};
        dialog.show();return accepted?current:null;
    }
    function firstColor(group,time,shapeOnly) {
        if(!group)return null;
        if(group.propertyType===PropertyType.PROPERTY)return group.propertyValueType===PropertyValueType.COLOR&&allowedColor(group)?group:null;
        if(!paletteGroupVisible(group,time))return null;
        for(var i=1;i<=group.numProperties;i++) {
            var found=firstColor(group.property(i),time,shapeOnly);if(found)return found;
        }
        return null;
    }
    function selectedTargets(layer,comp) {
        var selected=layer.selectedProperties,targets=[],seen={};
        for(var i=0;i<selected.length;i++) {
            var p=selected[i],found=firstColor(p,comp.time,false);
            if(!found)continue;
            // A selected containing group must not expand beyond a more precise selection.
            var specific=false;
            for(var j=0;j<selected.length;j++) {
                var parent=selected[j].parentProperty;
                while(parent){if(parent===p){specific=true;break;}parent=parent.parentProperty;}
                if(specific)break;
            }
            if(specific)continue;
            var key="",ancestor=found;
            while(ancestor&&ancestor.propertyDepth>0){key=ancestor.propertyIndex+"/"+key;ancestor=ancestor.parentProperty;}
            if(!seen[key]){seen[key]=true;targets.push(found);}
        }
        if(targets.length)return targets;
        // Shape layers always prefer the first enabled, visible fill/stroke.
        var shapes=layer.property("ADBE Root Vectors Group");
        var fallback=shapes?firstColor(shapes,comp.time,true):firstColor(layer.property("ADBE Effect Parade"),comp.time,false);
        var text=layer.property("ADBE Text Properties");
        if(!fallback&&text)fallback=firstColor(text.property("ADBE Text Animators"),comp.time,false);
        if(fallback)targets.push(fallback);
        return targets;
    }
    function applyProperty(property,swatch,controller,time) {
        if(controller&&!property.canSetExpression)throw Error("This color cannot accept an expression: "+property.name);
        if(property.expressionEnabled) {
            if(property.expression.indexOf("// Replace Colors swatch")!==0)throw Error("Existing expression preserved on "+property.name);
            // Clicking a different swatch rebinds an already-linked property;
            // it must not silently erase the expression and disconnect it.
            if(!controller)controller=ensureController(activeComp(),swatch);
        }
        var value=property.value,rgba=[swatch.rgb[0],swatch.rgb[1],swatch.rgb[2],value.length>3?value[3]:1];
        if(controller)setExpression(property,"// Replace Colors swatch\nvar c="+controllerExpression(controller)+";[c[0],c[1],c[2],value[3]];");
        else if(property.numKeys)property.setValueAtTime(time,rgba);
        else property.setValue(rgba);
    }
    function applySwatch(swatch) {
        var comp=activeComp(),layers=comp.selectedLayers.slice(0),changed=0,errors=[];
        if(!layers.length){setStatus("Select a layer or a color property in the timeline.");return;}
        try {
            // Capture properties before adding any controller effects.
            var plans=[];
            for(var i=0;i<layers.length;i++)if(layers[i].comment!==controlMarker&&layers[i].comment!==pickerMarker)plans.push({layer:layers[i],targets:selectedTargets(layers[i],comp)});
            var controller=null;
            for(i=0;i<plans.length;i++) {
                var plan=plans[i],layer=plan.layer,locked=layer.locked;
                try {
                    layer.locked=false;
                    if(plan.targets.length) {
                        for(var p=0;p<plan.targets.length;p++)try{applyProperty(plan.targets[p],swatch,controller,comp.time);changed++;}catch(e){errors.push(e.toString());}
                    } else if(layer.property("ADBE Text Properties")) {
                        var text=layer.property("ADBE Text Properties").property("ADBE Text Document"),doc=text.value;
                        if(controller || text.expressionEnabled) {
                            var animators=layer.property("ADBE Text Properties").property("ADBE Text Animators");
                            var animator=animators.addProperty("ADBE Text Animator");animator.name="Palette fill";
                            var fill=animator.property("ADBE Text Animator Properties").addProperty("ADBE Text Fill Color");
                            if(controller)setExpression(fill,"// Replace Colors swatch\n"+controllerExpression(controller));
                            else fill.setValue([swatch.rgb[0],swatch.rgb[1],swatch.rgb[2],1]);
                        } else {doc.fillColor=swatch.rgb.slice(0);if(text.numKeys)text.setValueAtTime(comp.time,doc);else text.setValue(doc);}
                        changed++;
                    } else if(layer instanceof AVLayer&&layer.source instanceof FootageItem&&layer.source.mainSource instanceof SolidSource) {
                        var effect=layer.property("ADBE Effect Parade").addProperty("ADBE Fill");effect.name="Palette solid color";
                        applyProperty(effect.property("ADBE Fill-0002"),swatch,controller,comp.time);changed++;
                    }
                } catch(e){errors.push(e.toString());}finally{layer.locked=locked;}
            }
        } finally{;}
        setStatus(changed+" color(s) "+(controller?"linked":"applied")+(errors.length?"; "+errors[0]:""));
    }
    function findOrAddSwatch(rgb) {
        if(activeSwatch&&matches(activeSwatch.rgb,rgb))return activeSwatch;
        for(var i=0;i<swatches.length;i++)if(matches(swatches[i].rgb,rgb))return swatches[i];
        var swatch=newSwatch(rgb,"");swatches.push(swatch);savePalette();renderPalette();return swatch;
    }
    function importASE() {
        ensureProjectPalette();
        var file=File.openDialog("Import Adobe Swatch Exchange (.ase)");if(!file)return;
        if(!/\.ase$/i.test(file.name))throw Error("Choose an .ase file.");
        file.encoding="BINARY";if(!file.open("r"))throw Error("Unable to open ASE file.");
        var palette;try{palette=parseASE(file.read());}finally{file.close();}
        for(var i=0;i<palette.swatches.length;i++)swatches.push(newSwatch(palette.swatches[i].rgb,palette.swatches[i].name));
        savePalette();renderPalette();setStatus(palette.swatches.length+" swatches appended"+(palette.converted?" (Lab/CMYK converted to RGB)":"")+(palette.skipped?"; unsupported swatches skipped":""));
    }
    function linkCompColors() {
        ensureProjectPalette();
        var comp=activeComp();
        // Linking must also cover colors absent from the existing palette. Before
        // v2.2.3 these were silently left without an expression (e.g. a red fill
        // when the palette contained only black, green, blue and pink).
        var discovered=collectCompPalette(comp),added=0;
        for(var d=0;d<discovered.colors.length;d++) {
            var present=false;
            for(var s=0;s<swatches.length;s++)if(matches(swatches[s].rgb,discovered.colors[d].rgb)){present=true;break;}
            if(!present){swatches.push(newSwatch(discovered.colors[d].rgb,""));added++;}
        }
        if(!swatches.length){setStatus("Add palette colors before linking.");return;}
        var colors=[],seen={},controllers=[];
        var layers=[];
        for(var l=1;l<=comp.numLayers;l++) {
            var layer=comp.layer(l);
            if(layer.comment!==controlMarker&&layer.comment!==pickerMarker&&layer.comment!==paletteMarker)layers.push(layer);
        }
        var stats={changed:0,errors:0,oldText:0,expressions:0};
        try {
            savePalette();
            var store=findPaletteComp(false);
            for(var i=0;i<swatches.length;i++) {
                var hex=aseHex(swatches[i].rgb);
                var used=false;
                for(var current=0;current<discovered.colors.length;current++)if(matches(swatches[i].rgb,discovered.colors[current].rgb)){used=true;break;}
                if(!used)continue;
                // Identical swatches resolve to the first palette slot.
                if(seen[hex])continue;
                seen[hex]=true;colors.push(swatches[i]);
                var stored=storedSwatchLayer(store,swatches[i].id);
                controllers.push(localController(comp,swatches[i],{comp:store.name,name:stored.name,effect:"Color"}));
            }
            var expression="// Replace Colors swatch\nvar c=value;var result=c;\n";
            for(i=0;i<colors.length;i++) {
                var test=[];
                for(var ch=0;ch<3;ch++)test.push("c["+ch+"]>=0&&c["+ch+"]<=1&&Math.round(c["+ch+"]*255)=="+Math.round(colors[i].rgb[ch]*255));
                expression+=(i?"else ":"")+"if("+test.join("&&")+"){var linked="+controllerExpression(controllers[i])+";result=[linked[0],linked[1],linked[2],c[3]];}\n";
            }
            expression+="result;";
            function findIndex(value){for(var n=0;n<colors.length;n++)if(matches(value,colors[n].rgb))return n;return -1;}
            function visit(group,flags) {
                var leaf=group.propertyType===PropertyType.PROPERTY;
                for(var p=1;p<=(leaf?1:group.numProperties);p++) {
                    try {
                        var property=leaf?group:group.property(p);
                        if(property.propertyType!==PropertyType.PROPERTY){if(paletteGroupVisible(property,comp.time))visit(property,flags);continue;}
                        var isText=property.propertyValueType===PropertyValueType.TEXT_DOCUMENT;
                        var isColor=property.propertyValueType===PropertyValueType.COLOR&&allowedColor(property);
                        if(!isText&&!isColor)continue;
                        if(property.expressionEnabled&&property.expression.indexOf("// Replace Colors swatch")!==0){stats.expressions++;continue;}
                        var currentIndex=isColor?findIndex(property.value):-1;
                        var found=isColor&&findIndex(property.value)>=0;
                        for(var k=property.numKeys?1:0;k<=property.numKeys;k++) {
                            var value=property.numKeys?property.keyValue(k):property.value;
                            if(isText){for(var n=0;n<colors.length;n++)textMatches(value,colors[n].rgb,flags[n],stats);}
                            else if(findIndex(value)>=0)found=true;
                        }
                        if(found){
                            if(!property.canSetExpression)throw Error("Color cannot accept expressions");
                            // Static colors bind directly. The old conditional
                            // expressions depended on obsolete underlying values.
                            var link=expression;
                            if(!property.numKeys&&currentIndex>=0)link="// Replace Colors swatch\nvar linked="+controllerExpression(controllers[currentIndex])+";[linked[0],linked[1],linked[2],value[3]];";
                            setExpression(property,link);stats.changed++;
                        }
                    } catch(error){stats.errors++;stats.detail=error.toString();}
                }
            }
            for(l=0;l<layers.length;l++) {
                layer=layers[l];var locked=layer.locked;layer.locked=false;
                try {
                    var flags=[];for(i=0;i<colors.length;i++)flags.push({fill:false,stroke:false});
                    var groups=layerColorGroups(layer);
                    for(var g=0;g<groups.length;g++)if(groups[g].propertyType===PropertyType.PROPERTY||paletteGroupVisible(groups[g],comp.time))visit(groups[g],flags);
                    for(i=0;i<colors.length;i++)if(flags[i].fill||flags[i].stroke)linkText(layer,flags[i],colors[i].rgb,controllers[i],stats);
                    if(layer instanceof AVLayer&&layer.source instanceof FootageItem&&layer.source.mainSource instanceof SolidSource) {
                        var index=findIndex(layer.source.mainSource.color);
                        var effects=layer.property("ADBE Effect Parade");
                        if(index>=0&&!effects.property("Linked solid color")) {
                            var fill=effects.addProperty("ADBE Fill");fill.name="Linked solid color";
                            try{setExpression(fill.property("ADBE Fill-0002"),"// Replace Colors swatch\n"+controllerExpression(controllers[index]));stats.changed++;}
                            catch(error){fill.remove();throw error;}
                        }
                    }
                } catch(error){stats.errors++;stats.detail=error.toString();}finally{layer.locked=locked;}
            }
        } finally{;}
        renderPalette();
        setStatus(stats.changed+" colors linked to project palette"+(added?"; "+added+" missing colors added":"")+(stats.expressions?"; "+stats.expressions+" existing expressions preserved":"")+(stats.errors?"; "+stats.errors+" errors: "+stats.detail:""));
    }
    // Native modal commands must run after the ScriptUI event has returned.
    var dispatchKey="RC_dispatch_"+(new Date().getTime());
    var deferredActions=[];
    // EffectCraft supports modal ScriptUI directly in event callbacks. Avoid
    // scheduled closures across separate script runs.
    function deferAction(action) { action(); }
    function handleSwatch(index,shift,alt) {
        if(ensureProjectPalette()){setStatus("Project palette loaded. Click the swatch again.");return;}
        if(index===swatches.length) {
            if(shift){importASE();return;}
            deferAction(function(){var rgb=picker([0,0,0]);if(rgb)deferAction(function(){swatches.push(newSwatch(rgb,""));savePalette();renderPalette();});});return;
        }
        var swatch=swatches[index];
        if(shift&&alt) {
            swatches.splice(index,1);if(activeSwatch===swatch)activeSwatch=null;
            savePalette();renderPalette();setStatus("Swatch removed. Existing linked colors are retained.");return;
        }
        if(shift) {
            deferAction(function(){
                var color=picker(swatch.rgb);if(!color)return;
                deferAction(function(){
                    var updated=newSwatch(color,swatch.name,swatch.id);
                    syncSwatch(updated);swatch.rgb=color;savePalette();
                    activeSwatch=swatch;toField.text=aseHex(swatch.rgb);toColorText=toField.text;renderPalette();setStatus("Swatch and linked project colors updated.");
                });
            });return;
        }
        activeSwatch=swatch;toField.text=aseHex(swatch.rgb);toColorText=toField.text;applySwatch(swatch);renderPalette();
    }
    var iconCache={},iconFolder=null;
    function palettePNG(kind,rgb) {
        var size=26,pixels=[],x,y;
        for(y=0;y<size;y++)for(x=0;x<size;x++) {
            var color=rgb||[0.18,0.18,0.18];
            if(x===0||y===0||x===size-1||y===size-1)color=[0.5,0.5,0.5];
            if(kind==="add"&&((x>=7&&x<=18&&y>=12&&y<=13)||(y>=7&&y<=18&&x>=12&&x<=13)))color=[1,1,1];
            if(kind==="refresh") {
                var dx=x-12.5,dy=y-12.5,distance=Math.sqrt(dx*dx+dy*dy);
                var arc=distance>=6&&distance<=8&&!(dx>2&&dy>2);
                var arrow=x>=16&&x<=21&&y>=13&&y<=18&&(x-16<=y-13);
                if(arc||arrow)color=[1,1,1];
            }
            if(kind==="folder") {
                var folderEdge=(x>=5&&x<=21&&(y===9||y===20))||(y>=9&&y<=20&&(x===5||x===21));
                var folderTab=(x>=6&&x<=12&&y===6)||(x===6&&y>=6&&y<=9)||(x>=12&&x<=15&&y===7);
                if(folderEdge||folderTab)color=[1,1,1];
            }
            if(kind==="link") {
                var ink=false;
                for(var ring=0;ring<2;ring++) {
                    var cx=ring?16:9,cy=ring?9:16;
                    var u=((x-cx)-(y-cy))*0.7071,v=((x-cx)+(y-cy))*0.7071;
                    var ellipse=u*u/30.25+v*v/12.25;
                    if(ellipse<=1&&ellipse>=0.42)ink=true;
                }
                if(x>=10&&x<=16&&Math.abs(x+y-25)<=1)ink=true;
                if(ink)color=[1,1,1];
            }
            if(kind==="selected"&&((x>=1&&x<=24&&(y===1||y===2||y===23||y===24))||(y>=1&&y<=24&&(x===1||x===2||x===23||x===24))))color=[0.2,0.65,1];
            pixels.push(Math.round(clamp(color[0])*255),Math.round(clamp(color[1])*255),Math.round(clamp(color[2])*255),255);
        }
        function bytes(values){var result="";for(var i=0;i<values.length;i++)result+=String.fromCharCode(values[i]&255);return result;}
        function u32(value){return bytes([value>>>24,value>>>16,value>>>8,value]);}
        function crc(text){var value=-1;for(var i=0;i<text.length;i++){value^=text.charCodeAt(i);for(var b=0;b<8;b++)value=(value>>>1)^((value&1)?0xEDB88320:0);}return (value^-1)>>>0;}
        function chunk(type,data){return u32(data.length)+type+data+u32(crc(type+data));}
        var raw="";
        for(y=0;y<size;y++){raw+="\x00";raw+=bytes(pixels.slice(y*size*4,(y+1)*size*4));}
        var a=1,b=0;for(var i=0;i<raw.length;i++){a=(a+raw.charCodeAt(i))%65521;b=(b+a)%65521;}
        var length=raw.length,inverse=65535-length;
        var zlib="\x78\x01\x01"+bytes([length,length>>>8,inverse,inverse>>>8])+raw+u32(b*65536+a);
        return "\x89PNG\r\n\x1a\n"+chunk("IHDR",u32(size)+u32(size)+"\x08\x06\x00\x00\x00")+chunk("IDAT",zlib)+chunk("IEND","");
    }
    function paletteIcon(kind,rgb) {
        var key=kind+(rgb?aseHex(rgb).substr(1):"");
        if(!iconCache[key])iconCache[key]=ScriptUI.newImage(palettePNG(kind,rgb));
        return iconCache[key];
    }
    var win=host instanceof Panel?host:new Window("palette","COLORmesc · EffectCraft",undefined,{resizeable:true});
    win.orientation="column";win.alignChildren=["fill","top"];win.margins=8;win.spacing=6;win.minimumSize=[180,260];
    var paletteGrid=win.add("group");paletteGrid.alignment=["fill","top"];paletteGrid.margins=0;
    // Manual child bounds allow responsive wrapping without destroying controls.
    paletteGrid.layout={layout:function(){},resize:function(){}};
    var paletteTiles=[],paletteRendering=false;
    function renderPalette() {
        if(paletteRendering)return;
        paletteRendering=true;
        try {
        var count=swatches.length+4,size=28,gap=4;
        var panelWidth=win.size&&win.size.width>0?win.size.width:320;
        var margins=win.margins,leftMargin=margins&&margins.left!==undefined?margins.left:8;
        var rightMargin=margins&&margins.right!==undefined?margins.right:8;
        var available=Math.max(size,panelWidth-leftMargin-rightMargin);
        var columns=Math.max(1,Math.floor((available+gap)/(size+gap)));
        var rows=Math.ceil(count/columns),height=rows*(size+gap)-gap;
        paletteGrid.minimumSize=[size,height];paletteGrid.maximumSize=[100000,height];
        paletteGrid.preferredSize=[available,height];
        // Keep controls alive while their click handlers are running. Removing
        // the clicked + button during its callback can crash ScriptUI in AE.
        for(var i=0;i<count;i++) {
            if(!paletteTiles[i]) {
                (function(index){
                    var tile=paletteGrid.add("iconbutton",undefined,undefined);tile.preferredSize=[28,28];
                    tile.addEventListener("mousedown",function(event){this.rcShift=event.shiftKey;this.rcAlt=event.altKey;if(event.button===2&&index<swatches.length){this.rcContextUntil=(new Date().getTime())+1000;deferAction(function(){handleSwatch(index,true,false);});}});
                    tile.onClick=function(){if(this.rcContextUntil&&(new Date().getTime())<this.rcContextUntil)return;var keys=ScriptUI.environment.keyboardState;var shift=this.rcShift||keys.shiftKey,alt=this.rcAlt||keys.altKey;this.rcShift=false;this.rcAlt=false;try{if(index===swatches.length+1){if(shift)cleanupPalette();else refreshPalette();}else if(index===swatches.length+2)importASE();else if(index===swatches.length+3){if(shift)unlinkCompColors();else linkCompColors();}else handleSwatch(index,shift,alt);}catch(e){setStatus(e.toString());alert(e.toString());}finally{try{this.active=false;}catch(focusError){}}};
                    // Native EffectCraft icon buttons dispatch onClick once; no duplicate click listener.

                    paletteTiles[index]=tile;
                })(i);
            }
            var currentTile=paletteTiles[i];
            if(!currentTile)throw Error("Unable to create palette button " + i);
            // Avoid chained conditional expressions on nullable swatches in the
            // legacy ExtendScript engine. The final two slots are not colors.
            if(i===swatches.length+3) {
                currentTile.helpTip="Link colors | Shift-click: unlink and retain current colors";
            } else if(i===swatches.length+2) {
                currentTile.helpTip="Import ASE palette";
            } else if(i===swatches.length+1) {
                currentTile.helpTip="Refresh project palette | Shift-click: clean unused stored colors";
            } else if(i===swatches.length) {
                currentTile.helpTip="Click: add color | Shift: import ASE";
            } else {
                var currentSwatch=swatches[i];
                if(currentSwatch&&currentSwatch.rgb)currentTile.helpTip="Click: apply "+aseHex(currentSwatch.rgb)+" | Shift/right-click: edit | Shift+Option/Alt: delete";
                else currentTile.helpTip="Empty swatch";
            }
            var iconKind="swatch",iconRGB=null;
            if(i===swatches.length)iconKind="add";
            else if(i===swatches.length+1)iconKind="refresh";
            else if(i===swatches.length+2)iconKind="folder";
            else if(i===swatches.length+3)iconKind="link";
            else if(swatches[i]){iconRGB=swatches[i].rgb;if(activeSwatch&&activeSwatch.id===swatches[i].id)iconKind="selected";}
            try{currentTile.active=false;}catch(focusError){}
            currentTile.image=paletteIcon(iconKind,iconRGB);
            currentTile.visible=true;
            var x=(i%columns)*(size+gap),y=Math.floor(i/columns)*(size+gap);
            currentTile.bounds=[x,y,x+size,y+size];
        }
        for(i=count;i<paletteTiles.length;i++)paletteTiles[i].visible=false;
        fitTextControls(available);
        win.layout.layout(true);
        win.layout.resize();
        } finally {paletteRendering=false;}
    }
    function refreshPalette(){loadPalette();renderPalette();setStatus("Project palette loaded. Save the AEP to retain changes.");}
    var importTools=win.add("group");
    importTools.add("button",undefined,"Read comp colors").onClick=function(){try{ensureProjectPalette();var p=collectCompPalette(activeComp());for(var i=0;i<p.colors.length;i++){var exists=false;for(var j=0;j<swatches.length;j++)if(matches(swatches[j].rgb,p.colors[i].rgb)){exists=true;break;}if(!exists)swatches.push(newSwatch(p.colors[i].rgb,""));}savePalette();renderPalette();setStatus("Composition colors added to the palette.");}catch(e){alert(e.toString());}};
    var replacePanel=win.add("panel",undefined,"Find and replace");replacePanel.alignChildren=["fill","top"];replacePanel.margins=[8,16,8,8];replacePanel.spacing=6;
    var fromColorText="#FFFFFF",toColorText="#000000";
    var row1=replacePanel.add("group");row1.spacing=4;var fromLabel=row1.add("statictext",undefined,"color to replace");var fromField=row1.add("edittext",undefined,"#FFFFFF");fromField.characters=8;fromField.name="colorToReplace";fromField.onChanging=fromField.onChange=function(){fromColorText=this.text;};
    var row2=replacePanel.add("group");row2.spacing=4;var toLabel=row2.add("statictext",undefined,"replace with");var toField=row2.add("edittext",undefined,"#000000");toField.characters=8;toField.name="replaceWith";toField.onChanging=toField.onChange=function(){toColorText=this.text;};
    var replaceButton=replacePanel.add("button",undefined,"Replace colors");
    replaceButton.alignment=["left","top"];replaceButton.preferredSize=[135,28];
    replaceButton.onClick=function(){var from=parseHex(fromColorText),to=parseHex(toColorText);if(!from||!to){alert("Enter valid hex colors.");return;}try{run(from,to,false);}catch(e){alert(e.toString());}};
    var helpText='Click color: apply | Shift: edit | Shift+Alt: delete\nShift+"Link colors" removes link\nShift+Refresh: clean unused colors';
    var statusText="";
    var helpLabel=win.add("statictext",undefined,helpText,{multiline:true});
    helpLabel.alignment=["fill","top"];helpLabel.minimumSize=[1,1];
    statusLabel=win.add("statictext",undefined,"",{multiline:true});statusLabel.minimumSize=[1,1];
    try {
        var compactFont=ScriptUI.newFont(helpLabel.graphics.font.family,helpLabel.graphics.font.style,10);
        helpLabel.graphics.font=compactFont;statusLabel.graphics.font=compactFont;
    } catch(fontError){}
    function wrapHelp(text,width,control) {
        var lines=[],paragraphs=text.split("\n");
        for(var p=0;p<paragraphs.length;p++) {
            var words=paragraphs[p].split(" "),line="";
            for(var w=0;w<words.length;w++) {
                var next=line?line+" "+words[w]:words[w];
                var length=next.length*6;
                try{var measured=control.graphics.measureString(next);if(typeof measured.width==="number")length=measured.width;else if(typeof measured[0]==="number")length=measured[0];}catch(e){}
                if(line&&length>width){lines.push(line);line=words[w];}else line=next;
            }
            lines.push(line);
        }
        return lines.join("\n");
    }
    function fitTextControls(width) {
        if(!replacePanel||!helpLabel||!statusLabel)return;
        var content=Math.max(130,width-16),stack=content<156;
        row1.orientation=row2.orientation=stack?"column":"row";
        row1.alignChildren=row2.alignChildren=["left","center"];
        fromLabel.preferredSize=toLabel.preferredSize=[78,18];
        var fieldWidth=stack?content:Math.max(70,content-82);
        fromField.minimumSize=toField.minimumSize=[70,23];
        fromField.preferredSize=toField.preferredSize=[fieldWidth,23];
        replaceButton.preferredSize=[Math.min(135,content),28];
        helpLabel.text=wrapHelp(helpText,width,helpLabel);
        var helpHeight=helpLabel.text.split("\n").length*13;
        helpLabel.preferredSize=[width,helpHeight];helpLabel.maximumSize=[100000,helpHeight];
        statusLabel.text=wrapHelp(statusText,width,statusLabel);
        var statusHeight=statusText?statusLabel.text.split("\n").length*13:0;
        statusLabel.preferredSize=[width,statusHeight];statusLabel.maximumSize=[100000,statusHeight];
    }
    loadPalette();renderPalette();
    win.onResizing=win.onResize=function(){renderPalette();};
    win.onShow=function(){renderPalette();};
    if(win instanceof Window){win.center();win.show();}
})(this);
