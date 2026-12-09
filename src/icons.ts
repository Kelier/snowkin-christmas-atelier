const PATHS:Record<string,string>={
 lamp:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
 tree:'<path d="m12 2-5 6h3l-5.5 6H8l-5 5h18l-5-5h3.5L14 8h3z"/><path d="M12 19v3"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
 cube:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10m-5-17 10 5.5"/>',
 book:'<path d="M3 5c3.2-1.4 5.9-1 9 1.2C15.1 4 17.8 3.6 21 5v14c-3.6-1.2-6.2-.7-9 1-2.8-1.7-5.4-2.2-9-1zM12 6v14"/>',
 save:'<path d="M5 3h12l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8"/>',
 shelf:'<rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="15" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/>',
 dice:'<rect x="3" y="3" width="18" height="18" rx="4" transform="rotate(-8 12 12)"/><circle cx="8" cy="9" r="1" fill="currentColor"/><circle cx="16" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',cross:'<path d="m6 6 12 12M18 6 6 18"/>',
 check:'<path d="m5 12 4 4 10-10"/>',undo:'<path d="M8 5 3 10l5 5M4 10h10a6 6 0 0 1 0 12" transform="translate(0 -2)"/>',
 redo:'<path d="m16 5 5 5-5 5m4-5H10a6 6 0 0 0 0 12" transform="translate(0 -2)"/>',
 spin:'<path d="M5 8a8 8 0 1 1-.2 8M2 8h4.5V3.5"/>',pause:'<path d="M8 5v14M16 5v14"/>',
 view:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><circle cx="12" cy="12" r="2.5"/>',
 expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
 hand:'<path d="M8 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7c0 4-2 7-6 7-3 0-4-1-6-3l-4.4-6a1.4 1.4 0 0 1 2-2z"/>',
 snow:'<path d="M12 2v20M3.4 7l17.2 10M3.4 17 20.6 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1 0-4m8 12v-4l4-1M4 13l4 1 0 4m8-12v4l4 1"/>',
 pine:'<path d="m12 2-5 6h3l-5 6h3l-4 5h16l-4-5h3l-5-6h3zM12 19v3"/>',
 spiral:'<path d="M12 2c-2 0-5 2-4 4 2 2 8 1 9 3 1 3-12 2-12 5s15 1 15 4c0 2-7 3-14 2M12 20v2"/>',
 broad:'<path d="m12 3-6 6h3l-6 6h4l-5 5h20l-5-5h4l-6-6h3zM12 20v2"/>',
 bin:'<path d="M3 6h18m-13 0V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
 download:'<path d="M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
 leaf:'<path d="M20 3C9 2 3 7 4 13c1 6 8 8 13 2 3-4 3-9 3-12zM4 21l12-13"/>',
 ornament:'<circle cx="12" cy="14" r="8"/><path d="M9 6V3h6v3M12 3V1M5 13c3 2 6-2 9 0s4 1 6 0"/>',
 sliders:'<path d="M3 6h8m4 0h6M3 12h2m4 0h12M3 18h12m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
 sparkle:'<path d="m12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/>'
};
/** 输出统一描边和尺寸的界面图标。 */
export function icon(name:string,size=18):string {return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(PATHS[name]??'')+'</svg>';}
