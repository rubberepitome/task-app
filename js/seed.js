import { cloneBuiltInThemes, DEFAULT_THEME_ID } from './themes.js';

function daysFromNow(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function createSeedState() {
  const now = new Date().toISOString();
  return {
    siteSettings: {
      appTitle: window.APP_CONFIG?.APP_NAME || 'Bounty Board',
      themeMode: 'per_user', // 'per_user' | 'site_wide'
      defaultThemeId: window.APP_CONFIG?.DEFAULT_THEME_ID || DEFAULT_THEME_ID,
      currencySymbol: window.APP_CONFIG?.CURRENCY_SYMBOL || '$'
    },
    users: [
      {
        id: 'u-admin',
        email: 'admin@example.com',
        displayName: 'You (Admin)',
        role: 'admin',
        activeTheme: 'minimal-slate',
        active: true
      },
      {
        id: 'u-alex',
        email: 'alex@example.com',
        displayName: 'Alex',
        role: 'member',
        activeTheme: 'cyberpunk-drone',
        active: true
      },
      {
        id: 'u-sam',
        email: 'sam@example.com',
        displayName: 'Sam',
        role: 'member',
        activeTheme: 'dark-gothic',
        active: true
      },
      {
        id: 'u-jordan',
        email: 'jordan@example.com',
        displayName: 'Jordan',
        role: 'member',
        activeTheme: 'girly-barbie',
        active: true
      },
      {
        id: 'u-maya',
        email: 'maya@example.com',
        displayName: 'Maya',
        role: 'member',
        activeTheme: 'minimal-slate',
        active: true
      }
    ],
    themes: cloneBuiltInThemes(),
    tasks: [
      {
        id: 't-101',
        title: 'Inventory Garage Storage Boxes',
        description: 'Count, photograph, and label all 12 storage bins. Update the shared inventory note with contents.',
        bounty: 25,
        status: 'open',
        assignedTo: '',
        deadline: daysFromNow(5),
        category: 'Logistics',
        createdBy: 'u-admin',
        createdAt: now,
        updatedAt: now
      },
      {
        id: 't-102',
        title: 'Design Team Event Flyer',
        description: 'Create a vertical PNG flyer (1080x1920) for next month’s meetup with QR code placeholder and clean layout.',
        bounty: 40,
        status: 'open',
        assignedTo: '',
        deadline: daysFromNow(7),
        category: 'Creative',
        createdBy: 'u-admin',
        createdAt: now,
        updatedAt: now
      },
      {
        id: 't-103',
        title: 'Audit Weekly Supply Checklist',
        description: 'Double-check quantities for consumables and flag anything running below two weeks of stock.',
        bounty: 15,
        status: 'assigned',
        assignedTo: 'u-alex',
        deadline: daysFromNow(2),
        category: 'Ops',
        createdBy: 'u-admin',
        createdAt: now,
        updatedAt: now
      },
      {
        id: 't-104',
        title: 'Deep Clean Studio Equipment Rack',
        description: 'Dust cables, coil spare XLR/HDMI lines with velcro straps, and label each shelf clearly.',
        bounty: 35,
        status: 'claimed',
        assignedTo: 'u-sam',
        deadline: daysFromNow(1),
        category: 'Maintenance',
        createdBy: 'u-admin',
        createdAt: now,
        updatedAt: now
      },
      {
        id: 't-105',
        title: 'Post Recap Carousel on Socials',
        description: 'Pick top 6 photos from last weekend, write short captions, and publish the recap post.',
        bounty: 30,
        status: 'pending_payout',
        assignedTo: 'u-jordan',
        deadline: daysFromNow(-1),
        category: 'Creative',
        createdBy: 'u-admin',
        createdAt: now,
        updatedAt: now
      },
      {
        id: 't-106',
        title: 'Backup Shared Media Drive',
        description: 'Mirror latest project folder to the archival drive and verify checksum count matches.',
        bounty: 20,
        status: 'paid',
        assignedTo: 'u-maya',
        deadline: daysFromNow(-4),
        category: 'Tech',
        createdBy: 'u-admin',
        createdAt: now,
        updatedAt: now
      }
    ],
    payoutLogs: [
      {
        id: 'p-101',
        taskId: 't-106',
        userId: 'u-maya',
        amount: 20,
        method: 'Venmo',
        note: 'Verified backup folder',
        paidBy: 'u-admin',
        paidAt: daysFromNow(-3)
      }
    ]
  };
}
