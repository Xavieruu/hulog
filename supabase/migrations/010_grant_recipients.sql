alter table hulog.grants add column recipient_device uuid references hulog.devices(id);
create unique index grant_per_device on hulog.grants(space,epoch,member,recipient_device)
 where recipient_device is not null;
